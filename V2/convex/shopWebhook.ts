import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import { env } from './_generated/server'
import {
  MAX_STRIPE_WEBHOOK_BYTES,
  stripeCheckoutEnabled,
  stripeSecretKeyKind,
  verifyStripeSignature,
} from './shopStripe'

export const stripeWebhook = httpAction(async (ctx, req) => {
  if (
    !stripeCheckoutEnabled({
      paidCheckoutEnabled: env.PAID_CHECKOUT_ENABLED,
      secretKey: env.STRIPE_SECRET_KEY,
      webhookSecret: env.STRIPE_WEBHOOK_SECRET,
      cloudUrl: env.CONVEX_CLOUD_URL,
    })
  ) {
    return new Response('Not found', { status: 404 })
  }

  const raw = await req.text()
  if (raw.length > MAX_STRIPE_WEBHOOK_BYTES) {
    return new Response('Payload too large', { status: 413 })
  }
  const signature = req.headers.get('Stripe-Signature') ?? ''
  const valid = await verifyStripeSignature(
    raw,
    signature,
    env.STRIPE_WEBHOOK_SECRET!.trim(),
  )
  if (!valid) {
    return new Response('Invalid signature', { status: 400 })
  }

  let event: {
    type?: unknown
    livemode?: unknown
    data?: { object?: Record<string, unknown> }
  }
  try {
    event = JSON.parse(raw) as typeof event
  } catch {
    return new Response('Invalid JSON', { status: 400 })
  }

  const keyKind = stripeSecretKeyKind(env.STRIPE_SECRET_KEY)
  if (keyKind === 'test' && event.livemode !== false) {
    return new Response('Live events rejected', { status: 400 })
  }
  if (keyKind === 'live' && event.livemode !== true) {
    return new Response('Test events rejected', { status: 400 })
  }
  if (event.type !== 'checkout.session.completed') {
    return Response.json({ ok: true, ignored: true })
  }

  const session = event.data?.object
  if (!session || typeof session.id !== 'string') {
    return new Response('Missing session', { status: 400 })
  }
  if (session.payment_status !== 'paid') {
    return Response.json({ ok: true, ignored: true })
  }
  const metadata =
    session.metadata && typeof session.metadata === 'object'
      ? (session.metadata as Record<string, unknown>)
      : {}
  if (metadata.naturklubben_shop !== 'true') {
    return Response.json({ ok: true, ignored: true })
  }
  const orderId =
    typeof metadata.order_id === 'string'
      ? metadata.order_id
      : typeof session.client_reference_id === 'string'
        ? session.client_reference_id
        : ''
  if (!orderId) {
    return new Response('Missing order', { status: 400 })
  }
  const amountOre =
    typeof session.amount_total === 'number' ? session.amount_total : NaN
  if (!Number.isInteger(amountOre)) {
    return new Response('Missing amount', { status: 400 })
  }

  const result = await ctx.runMutation(internal.shop.markOrderPaid, {
    orderId,
    stripeSessionId: session.id,
    stripePaymentIntentId:
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : undefined,
    amountOre,
  })

  if (!result.duplicate) {
    await ctx.runAction(internal.shopCheckout.sendPreorderConfirmation, {
      orderId: result.orderId,
    })
  }

  return Response.json({ ok: true, duplicate: result.duplicate })
})
