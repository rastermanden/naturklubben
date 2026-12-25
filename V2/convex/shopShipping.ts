/**
 * Fragvalg til klubshoppen. Samme tre muligheder som CalmPacer:
 * DAO pakkeshop som standard, GLS pakkeshop og PostNord hjemmelevering.
 *
 * Produktkoderne er dem, CalmPacer bekræftede på Shipmondo-kontoen
 * 23. december 2026. Fragtprisen sætter en administrator. Uden pris kan
 * fragten ikke vælges til køb.
 */

export const SHIPPING_METHODS = [
  {
    id: 'dao_pickup',
    label: 'DAO pakkeshop',
    carrier: 'dao',
    pickup: true,
    productCode: 'DAO_STS',
    serviceCodes: 'EMAIL_NT',
    isDefault: true,
  },
  {
    id: 'gls_pickup',
    label: 'GLS pakkeshop',
    carrier: 'gls',
    pickup: true,
    productCode: 'GLSDK_SD',
    serviceCodes: 'EMAIL_NT',
    isDefault: false,
  },
  {
    id: 'postnord_home',
    label: 'PostNord hjemmelevering',
    carrier: 'postnord',
    pickup: false,
    productCode: 'PDK_MH',
    serviceCodes: '',
    isDefault: false,
  },
] as const

export type ShippingMethodId = (typeof SHIPPING_METHODS)[number]['id']

export function shippingMethodById(id: string) {
  return SHIPPING_METHODS.find((method) => method.id === id) ?? null
}

export const ZIP_DK_RE = /^\d{4}$/
export const PICKUP_ID_RE = /^[A-Za-z0-9_-]{1,40}$/
