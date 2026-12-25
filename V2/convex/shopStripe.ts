/**
 * Stripe Checkout til klubshoppen.
 *
 * Nøglerne læses kun fra Convex-miljøet. `PAID_CHECKOUT_ENABLED` skal være
 * præcis `true`, ellers er betalt checkout slået fra.
 *
 * På preview og udvikling accepteres testnøgler (`sk_test_`, `rk_test_`,
 * `rkcs_test_`). I produktion (`quaint-parakeet-652`) kræves live-nøgler.
 * Live-nøgler er derfor ikke nødvendige for at merge.
 *
 * Hvilken Stripe-konto nøglerne hører til, afgør kun miljøvariablerne.
 * Koden antager ikke et bestemt firmanavn eller en separat forretning.
 *
 * MobilePay slås til sammen med kort, fordi Checkout i Danmark understøtter
 * `mobilepay` ved DKK.
 */

export const STRIPE_API_BASE = 'https://api.stripe.com/v1'
export const STRIPE_TIMEOUT_MS = 10_000
export const STRIPE_SIG_TOLERANCE_S = 300
export const MAX_STRIPE_WEBHOOK_BYTES = 65_536

const TEST_KEY_RE = /^(sk|rk|rkcs)_test_[A-Za-z0-9_]{16,}$/
const LIVE_KEY_RE = /^(sk|rk|rkcs)_live_[A-Za-z0-9_]{16,}$/
const WEBHOOK_SECRET_RE = /^whsec_[A-Za-z0-9_]{16,}$/
const HEX64_RE = /^[0-9a-f]{64}$/

export function stripeSecretKeyKind(
  key: string | undefined,
): 'test' | 'live' | null {
  const trimmed = key?.trim() ?? ''
  if (TEST_KEY_RE.test(trimmed)) return 'test'
  if (LIVE_KEY_RE.test(trimmed)) return 'live'
  return null
}

export const PRODUCTION_CONVEX_HOST = 'quaint-parakeet-652'

export function isProductionConvex(cloudUrl: string | undefined): boolean {
  return (cloudUrl ?? '').includes(PRODUCTION_CONVEX_HOST)
}

export function stripeCheckoutEnabled(input: {
  paidCheckoutEnabled: string | undefined
  secretKey: string | undefined
  webhookSecret: string | undefined
  cloudUrl: string | undefined
}): boolean {
  if (input.paidCheckoutEnabled !== 'true') return false
  return stripeWebhookEnabled(input)
}

/** Webhook skal stadig tage imod betalte sessioner, selv om nyt køb er slået fra. */
export function stripeWebhookEnabled(input: {
  secretKey: string | undefined
  webhookSecret: string | undefined
  cloudUrl: string | undefined
}): boolean {
  const kind = stripeSecretKeyKind(input.secretKey)
  const webhook = input.webhookSecret?.trim() ?? ''
  if (!WEBHOOK_SECRET_RE.test(webhook)) return false
  if (isProductionConvex(input.cloudUrl)) return kind === 'live'
  return kind === 'test'
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

export async function hmacSha256Hex(
  secret: string,
  message: string,
): Promise<string> {
  const enc = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message))
  return Array.from(new Uint8Array(sig))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

export async function verifyStripeSignature(
  rawBody: string,
  sigHeader: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!sigHeader.trim()) return false
  let timestamp: number | null = null
  const v1Sigs: string[] = []
  for (const part of sigHeader.split(',')) {
    const idx = part.indexOf('=')
    if (idx <= 0) continue
    const key = part.slice(0, idx).trim()
    const value = part.slice(idx + 1).trim()
    if (key === 't' && /^\d{1,15}$/.test(value)) timestamp = Number(value)
    else if (key === 'v1' && HEX64_RE.test(value)) v1Sigs.push(value)
  }
  if (timestamp === null || v1Sigs.length === 0) return false
  if (Math.abs(nowSec - timestamp) > STRIPE_SIG_TOLERANCE_S) return false
  const expected = await hmacSha256Hex(secret, `${timestamp}.${rawBody}`)
  return v1Sigs.some((sig) => timingSafeEqualHex(sig, expected))
}

export function formatDkkFromOre(ore: number): string {
  const kr = (ore / 100).toFixed(2).replace('.', ',')
  return `${kr} kr.`
}

export type StripeCheckoutInput = {
  secretKey: string
  customerEmail: string
  productName: string
  productDescription: string
  unitAmountOre: number
  shippingLabel: string
  shippingAmountOre: number
  orderId: string
  successUrl: string
  cancelUrl: string
  fetchImpl: typeof fetch
}

export async function createStripeCheckoutSession(
  input: StripeCheckoutInput,
): Promise<{ id: string; url: string }> {
  const params = new URLSearchParams()
  params.set('mode', 'payment')
  params.set('locale', 'da')
  params.set('customer_email', input.customerEmail)
  params.set('payment_method_types[0]', 'card')
  params.set('payment_method_types[1]', 'mobilepay')
  params.set('line_items[0][quantity]', '1')
  params.set('line_items[0][price_data][currency]', 'dkk')
  params.set(
    'line_items[0][price_data][unit_amount]',
    String(input.unitAmountOre),
  )
  params.set('line_items[0][price_data][product_data][name]', input.productName)
  params.set(
    'line_items[0][price_data][product_data][description]',
    input.productDescription,
  )
  params.set('shipping_options[0][shipping_rate_data][type]', 'fixed_amount')
  params.set(
    'shipping_options[0][shipping_rate_data][fixed_amount][amount]',
    String(input.shippingAmountOre),
  )
  params.set(
    'shipping_options[0][shipping_rate_data][fixed_amount][currency]',
    'dkk',
  )
  params.set(
    'shipping_options[0][shipping_rate_data][display_name]',
    input.shippingLabel,
  )
  params.set('metadata[naturklubben_shop]', 'true')
  params.set('metadata[order_id]', input.orderId)
  params.set('client_reference_id', input.orderId)
  params.set('success_url', input.successUrl)
  params.set('cancel_url', input.cancelUrl)

  const response = await input.fetchImpl(
    `${STRIPE_API_BASE}/checkout/sessions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.secretKey.trim()}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
      signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    },
  )
  const data = (await response.json().catch(() => null)) as {
    id?: unknown
    url?: unknown
    error?: { message?: unknown }
  } | null
  if (
    !response.ok ||
    typeof data?.id !== 'string' ||
    typeof data?.url !== 'string'
  ) {
    throw new Error('STRIPE_SESSION_FAILED')
  }
  return { id: data.id, url: data.url }
}

export async function refundStripePayment(input: {
  secretKey: string
  paymentIntentId: string
  idempotencyKey: string
  fetchImpl: typeof fetch
}): Promise<{ refundId: string }> {
  const params = new URLSearchParams()
  params.set('payment_intent', input.paymentIntentId)
  const response = await input.fetchImpl(`${STRIPE_API_BASE}/refunds`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${input.secretKey.trim()}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Idempotency-Key': input.idempotencyKey,
    },
    body: params.toString(),
    signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
  })
  const data = (await response.json().catch(() => null)) as {
    id?: unknown
  } | null
  if (!response.ok || typeof data?.id !== 'string') {
    throw new Error('STRIPE_REFUND_FAILED')
  }
  return { refundId: data.id }
}

export async function retrieveStripeCheckoutSession(input: {
  secretKey: string
  sessionId: string
  fetchImpl: typeof fetch
}): Promise<{ status: string; paymentStatus: string }> {
  const response = await input.fetchImpl(
    `${STRIPE_API_BASE}/checkout/sessions/${encodeURIComponent(input.sessionId)}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.secretKey.trim()}` },
      signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    },
  )
  const data = (await response.json().catch(() => null)) as {
    status?: unknown
    payment_status?: unknown
  } | null
  if (
    !response.ok ||
    typeof data?.status !== 'string' ||
    typeof data?.payment_status !== 'string'
  ) {
    throw new Error('STRIPE_SESSION_LOOKUP_FAILED')
  }
  return { status: data.status, paymentStatus: data.payment_status }
}

export function stripeSessionIsExpiredOrUnpaid(session: {
  status: string
  paymentStatus: string
}): boolean {
  if (session.paymentStatus === 'paid') return false
  if (session.status === 'open') return false
  return session.status === 'expired' || session.paymentStatus === 'unpaid'
}

export async function findStripeFullRefund(input: {
  secretKey: string
  paymentIntentId: string
  amountOre: number
  fetchImpl: typeof fetch
}): Promise<{ state: 'full' | 'pending' | 'none'; refundId: string | null }> {
  const qs = new URLSearchParams({
    payment_intent: input.paymentIntentId,
    limit: '20',
  })
  const response = await input.fetchImpl(
    `${STRIPE_API_BASE}/refunds?${qs.toString()}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${input.secretKey.trim()}` },
      signal: AbortSignal.timeout(STRIPE_TIMEOUT_MS),
    },
  )
  const data = (await response.json().catch(() => null)) as {
    data?: Array<{ id?: unknown; status?: unknown; amount?: unknown }>
  } | null
  if (!response.ok || !Array.isArray(data?.data)) {
    throw new Error('STRIPE_REFUND_LOOKUP_FAILED')
  }
  let succeeded = 0
  let pending = false
  let refundId: string | null = null
  for (const row of data.data) {
    if (typeof row.amount !== 'number') continue
    if (row.status === 'pending') pending = true
    if (row.status === 'succeeded') {
      succeeded += row.amount
      if (typeof row.id === 'string' && row.id.startsWith('re_')) {
        refundId = row.id
      }
    }
  }
  if (pending) return { state: 'pending', refundId: null }
  if (succeeded >= input.amountOre && refundId) {
    return { state: 'full', refundId }
  }
  return { state: 'none', refundId: null }
}
