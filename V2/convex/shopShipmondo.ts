/**
 * Shipmondo-kald til klubshoppen.
 *
 * Uden `SHIPMONDO_API_USER` og `SHIPMONDO_API_KEY` er fragten synlig, men
 * pakkeshopsøgning og labels er slået fra. DAO kræver modtagerens e-mail,
 * fordi servicen `EMAIL_NT` sender besked, når pakken ligger klar.
 */

import {
  PICKUP_ID_RE,
  ZIP_DK_RE,
  shippingMethodById,
  type ShippingMethodId,
} from './shopShipping'

export const SHIPMONDO_API_BASE = 'https://app.shipmondo.com/api/public/v3'
export const SHIPMONDO_TIMEOUT_MS = 8_000
export const DEFAULT_PARCEL_WEIGHT_G = 250

export function shipmondoEnabled(input: {
  apiUser: string | undefined
  apiKey: string | undefined
}): boolean {
  return Boolean(input.apiUser?.trim() && input.apiKey?.trim())
}

export type ShopSender = {
  name: string
  address1: string
  postalCode: string
  city: string
  email: string
}

export function shopSenderFromEnv(input: {
  name: string | undefined
  address1: string | undefined
  postalCode: string | undefined
  city: string | undefined
  email: string | undefined
}): ShopSender | null {
  const name = input.name?.trim() ?? ''
  const address1 = input.address1?.trim() ?? ''
  const postalCode = input.postalCode?.trim() ?? ''
  const city = input.city?.trim() ?? ''
  const email = input.email?.trim() ?? ''
  if (!name || !address1 || !ZIP_DK_RE.test(postalCode) || !city || !email) {
    return null
  }
  return { name, address1, postalCode, city, email }
}

async function shipmondoFetch(
  apiUser: string,
  apiKey: string,
  path: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; status: number; data: unknown }> {
  const auth = btoa(`${apiUser.trim()}:${apiKey.trim()}`)
  const response = await fetchImpl(`${SHIPMONDO_API_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Basic ${auth}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(SHIPMONDO_TIMEOUT_MS),
  })
  const data = await response.json().catch(() => null)
  return { ok: response.ok, status: response.status, data }
}

export type PickupPoint = {
  id: string
  name: string
  address: string
  zipcode: string
  city: string
}

export async function listPickupPoints(input: {
  apiUser: string
  apiKey: string
  carrier: 'dao' | 'gls'
  zipcode: string
  fetchImpl: typeof fetch
}): Promise<PickupPoint[]> {
  if (!ZIP_DK_RE.test(input.zipcode)) {
    throw new Error('SHOP_ZIP_INVALID')
  }
  const method =
    input.carrier === 'dao'
      ? shippingMethodById('dao_pickup')
      : shippingMethodById('gls_pickup')
  if (!method) throw new Error('SHOP_CARRIER_INVALID')
  const qs = new URLSearchParams({
    product_code: method.productCode,
    country_code: 'DK',
    zipcode: input.zipcode,
    quantity: '10',
  })
  const result = await shipmondoFetch(
    input.apiUser,
    input.apiKey,
    `/service_point/service_points?${qs.toString()}`,
    { method: 'GET' },
    input.fetchImpl,
  )
  if (!result.ok || !Array.isArray(result.data)) {
    throw new Error('SHIPMONDO_PICKUP_FAILED')
  }
  return result.data
    .slice(0, 10)
    .map((raw) => {
      const point = raw as Record<string, unknown>
      return {
        id: String(point.id ?? '').slice(0, 40),
        name: String(point.name ?? '').slice(0, 120),
        address: String(point.address ?? '').slice(0, 120),
        zipcode: String(point.zipcode ?? '').slice(0, 10),
        city: String(point.city ?? '').slice(0, 60),
      }
    })
    .filter((point) => PICKUP_ID_RE.test(point.id) && point.name.length > 0)
}

export type CreateShipmentInput = {
  apiUser: string
  apiKey: string
  sender: ShopSender
  methodId: ShippingMethodId
  receiver: {
    name: string
    address1: string
    address2?: string
    postalCode: string
    city: string
    email: string
    mobile?: string
  }
  pickupPointId?: string
  weightG: number
  reference: string
  testMode: boolean
  fetchImpl: typeof fetch
}

export async function createShipmondoShipment(
  input: CreateShipmentInput,
): Promise<{ shipmentId: string; trackingCode: string | null }> {
  const method = shippingMethodById(input.methodId)
  if (!method) throw new Error('SHOP_SHIPPING_INVALID')
  if (!input.receiver.email.trim()) {
    throw new Error('SHOP_RECEIVER_EMAIL_REQUIRED')
  }
  if (
    !input.receiver.address1.trim() ||
    !ZIP_DK_RE.test(input.receiver.postalCode) ||
    !input.receiver.city.trim()
  ) {
    throw new Error('SHOP_ADDRESS_INVALID')
  }
  if (
    !Number.isInteger(input.weightG) ||
    input.weightG < 50 ||
    input.weightG > 5000
  ) {
    throw new Error('SHOP_WEIGHT_INVALID')
  }

  const receiver: Record<string, string> = {
    type: 'receiver',
    name: input.receiver.name.slice(0, 80),
    address1: input.receiver.address1.slice(0, 80),
    postal_code: input.receiver.postalCode,
    city: input.receiver.city.slice(0, 60),
    country_code: 'DK',
    email: input.receiver.email,
  }
  if (input.receiver.address2?.trim()) {
    receiver.address2 = input.receiver.address2.trim().slice(0, 80)
  }
  const mobile = input.receiver.mobile?.replace(/[^\d+]/g, '') ?? ''
  if (/\d/.test(mobile)) {
    receiver.mobile = mobile.slice(0, 16)
  }

  const shipment: Record<string, unknown> = {
    own_agreement: false,
    product_code: method.productCode,
    service_codes: method.serviceCodes,
    parties: [
      {
        type: 'sender',
        name: input.sender.name,
        address1: input.sender.address1,
        postal_code: input.sender.postalCode,
        city: input.sender.city,
        country_code: 'DK',
        email: input.sender.email,
      },
      receiver,
    ],
    parcels: [{ weight: input.weightG }],
    reference: input.reference,
    test_mode: input.testMode,
  }

  if (method.pickup) {
    const pointId = input.pickupPointId?.trim() ?? ''
    if (pointId) {
      if (!PICKUP_ID_RE.test(pointId)) throw new Error('SHOP_PICKUP_INVALID')
      shipment.service_point_id = pointId
      shipment.automatic_select_service_point = false
    } else {
      shipment.automatic_select_service_point = true
    }
  }

  const result = await shipmondoFetch(
    input.apiUser,
    input.apiKey,
    '/shipments',
    { method: 'POST', body: JSON.stringify(shipment) },
    input.fetchImpl,
  )
  const data = result.data as { id?: unknown; pkg_no?: unknown } | null
  const rawId =
    data?.id !== undefined && data.id !== null ? String(data.id) : ''
  if (!result.ok || !/^\d{1,20}$/.test(rawId)) {
    throw new Error('SHIPMONDO_SHIPMENT_FAILED')
  }
  const tracking =
    typeof data?.pkg_no === 'string' && data.pkg_no.trim()
      ? data.pkg_no.trim().slice(0, 80)
      : null
  return { shipmentId: rawId, trackingCode: tracking }
}

export async function findShipmondoShipmentByReference(input: {
  apiUser: string
  apiKey: string
  reference: string
  fetchImpl: typeof fetch
}): Promise<{ shipmentId: string; trackingCode: string | null } | null> {
  const qs = new URLSearchParams({ reference: input.reference })
  const result = await shipmondoFetch(
    input.apiUser,
    input.apiKey,
    `/shipments?${qs.toString()}`,
    { method: 'GET' },
    input.fetchImpl,
  )
  if (!result.ok || !Array.isArray(result.data)) {
    throw new Error('SHIPMONDO_LOOKUP_FAILED')
  }
  const match = result.data.find((row) => {
    if (!row || typeof row !== 'object') return false
    return (row as { reference?: unknown }).reference === input.reference
  }) as { id?: unknown; pkg_no?: unknown } | undefined
  if (!match) return null
  const rawId =
    match.id !== undefined && match.id !== null ? String(match.id) : ''
  if (!/^\d{1,20}$/.test(rawId)) {
    throw new Error('SHIPMONDO_LOOKUP_FAILED')
  }
  const tracking =
    typeof match?.pkg_no === 'string' && match.pkg_no.trim()
      ? match.pkg_no.trim().slice(0, 80)
      : null
  return { shipmentId: rawId, trackingCode: tracking }
}

/**
 * Henter label-PDF. Shipmondo test_mode laver ingen PDF. Det er ikke en fejl.
 */
export async function fetchShipmondoLabelPdf(input: {
  apiUser: string
  apiKey: string
  shipmentId: string
  testMode: boolean
  fetchImpl: typeof fetch
}): Promise<string | null> {
  if (!/^\d{1,20}$/.test(input.shipmentId)) {
    throw new Error('SHOP_SHIPMENT_ID_INVALID')
  }
  const result = await shipmondoFetch(
    input.apiUser,
    input.apiKey,
    `/shipments/${input.shipmentId}/labels?label_format=a4_pdf`,
    { method: 'GET' },
    input.fetchImpl,
  )
  const labels = Array.isArray(result.data) ? result.data : []
  const label = labels.find(
    (row) =>
      row &&
      typeof row === 'object' &&
      typeof (row as { base64?: unknown }).base64 === 'string',
  ) as { base64: string } | undefined
  if (!label?.base64) {
    if (input.testMode) return null
    throw new Error('SHIPMONDO_LABEL_MISSING')
  }
  return label.base64
}
