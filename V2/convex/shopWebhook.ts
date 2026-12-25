import { httpAction } from './_generated/server'
import { internal } from './_generated/api'
import { env } from './_generated/server'
import {
  MAX_STRIPE_WEBHOOK_BYTES,
  stripeSecretKeyKind,
  findStripeFullRefund,
  stripeWebhookEnabled,
  verifyStripeSignature,
} from './shopStripe'

export const stripeWebhook = httpAction(async (ctx, req) => {
  if (
    !stripeWebhookEnabled({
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

  const object = event.data?.object
  if (event.type === 'checkout.session.expired') {
    const sessionId = typeof object?.id === 'string' ? object.id : ''
    if (!sessionId) return new Response('Missing session', { status: 400 })
    await ctx.runMutation(internal.shop.cancelPendingOrder, {
      stripeSessionId: sessionId,
    })
    return Response.json({ ok: true })
  }

  if (event.type === 'charge.refunded') {
    if (object?.refunded !== true) {
      return Response.json({ ok: true, ignored: true })
    }
    const paymentIntent =
      typeof object?.payment_intent === 'string' ? object.payment_intent : ''
    if (!paymentIntent) {
      return Response.json({ ok: true, ignored: true })
    }
    const refunds =
      object.refunds && typeof object.refunds === 'object'
        ? (object.refunds as { data?: Array<{ id?: unknown }> })
        : null
    let refundId =
      typeof refunds?.data?.[0]?.id === 'string' ? refunds.data[0].id : ''
    if (!refundId.startsWith('re_')) {
      const orderForAmount = await ctx.runQuery(
        internal.shop.orderByPaymentIntent,
        { paymentIntentId: paymentIntent },
      )
      if (!orderForAmount) return Response.json({ ok: true, ignored: true })
      try {
        refundId =
          (await findStripeFullRefund({
            secretKey: env.STRIPE_SECRET_KEY!.trim(),
            paymentIntentId: paymentIntent,
            amountOre: orderForAmount.amountOre,
            fetchImpl: fetch,
          })) ?? ''
      } catch {
        return new Response('Refund lookup failed', { status: 500 })
      }
    }
    if (!refundId.startsWith('re_')) {
      return Response.json({ ok: true, ignored: true })
    }
    const order = await ctx.runQuery(internal.shop.orderByPaymentIntent, {
      paymentIntentId: paymentIntent,
    })
    if (!order) return Response.json({ ok: true, ignored: true })
    await ctx.runMutation(internal.shop.markOrderRefunded, {
      orderId: order._id,
      stripeRefundId: refundId,
    })
    return Response.json({ ok: true })
  }

  if (event.type !== 'checkout.session.completed') {
    return Response.json({ ok: true, ignored: true })
  }

  const session = object
  if (!session || typeof session.id !== 'string') {
    return new Response('Missing session', { status: 400 })
  }
  if (session.payment_status !== 'paid') {
    return Response.json({ ok: true, ignored: true })
  }
  if (session.currency !== 'dkk') {
    return new Response('Wrong currency', { status: 400 })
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
    currency: 'dkk',
  })

  return Response.json({ ok: true, duplicate: result.duplicate })
})
