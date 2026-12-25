import { ConvexError, v } from 'convex/values'
import { action, env, internalAction, query } from './_generated/server'
import { internal } from './_generated/api'
import { requireProfile } from './authz'
import type { Id } from './_generated/dataModel'
import type { PickupPoint } from './shopShipmondo'
import {
  createShipmondoShipment,
  findShipmondoShipmentByReference,
  listPickupPoints,
  shipmondoEnabled,
  shopSenderFromEnv,
} from './shopShipmondo'
import { PICKUP_ID_RE, ZIP_DK_RE, shippingMethodById } from './shopShipping'
import {
  createStripeCheckoutSession,
  findStripeFullRefund,
  isProductionConvex,
  refundStripePayment,
  retrieveStripeCheckoutSession,
  stripeCheckoutEnabled,
  stripeSecretKeyKind,
  stripeSessionIsExpiredOrUnpaid,
  stripeWebhookEnabled,
} from './shopStripe'
import {
  preorderConfirmationMail,
  sendShopMail,
  shippedMail,
  shippingLabelFor,
} from './shopMail'
import { shippingMethodValidator } from './tables/shop'
import { shopClaimIsStale } from './shop'

function checkoutReady(): boolean {
  return stripeCheckoutEnabled({
    paidCheckoutEnabled: env.PAID_CHECKOUT_ENABLED,
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
    cloudUrl: env.CONVEX_CLOUD_URL,
  })
}

function shopPageUrl(path: string): string {
  const site = (env.SITE_URL ?? 'https://naturklubben.dk').replace(/\/+$/, '')
  const base = (env.APP_BASE_PATH ?? '/').replace(/\/+$/, '')
  const prefix = `${site}${base === '' ? '' : base}`
  return `${prefix}${path}`
}

export const checkoutStatus = query({
  args: {},
  handler: async (
    ctx,
  ): Promise<{ checkoutEnabled: boolean; pickupSearchEnabled: boolean }> => {
    await requireProfile(ctx)
    return {
      checkoutEnabled: checkoutReady(),
      pickupSearchEnabled: shipmondoEnabled({
        apiUser: env.SHIPMONDO_API_USER,
        apiKey: env.SHIPMONDO_API_KEY,
      }),
    }
  },
})

export const pickupPoints = action({
  args: {
    carrier: v.union(v.literal('dao'), v.literal('gls')),
    zipcode: v.string(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    enabled: boolean
    points: PickupPoint[]
    message: string | null
  }> => {
    await ctx.runQuery(internal.shop.viewerForCheckout, {})
    if (!ZIP_DK_RE.test(args.zipcode)) {
      throw new ConvexError('SHOP_ZIP_INVALID')
    }
    if (
      !shipmondoEnabled({
        apiUser: env.SHIPMONDO_API_USER,
        apiKey: env.SHIPMONDO_API_KEY,
      })
    ) {
      return {
        enabled: false,
        points: [],
        message:
          'Pakkeshopsøgning åbner, når fragten er sat op. Du kan stadig vælge fragttype.',
      }
    }
    try {
      const points = await listPickupPoints({
        apiUser: env.SHIPMONDO_API_USER!.trim(),
        apiKey: env.SHIPMONDO_API_KEY!.trim(),
        carrier: args.carrier,
        zipcode: args.zipcode,
        fetchImpl: fetch,
      })
      return { enabled: true, points, message: null }
    } catch (error) {
      if (error instanceof ConvexError) throw error
      throw new ConvexError('SHIPMONDO_PICKUP_FAILED')
    }
  },
})

export const createCheckout = action({
  args: {
    productSlug: v.string(),
    shippingMethod: shippingMethodValidator,
    pickupPointId: v.optional(v.string()),
    pickupPointName: v.optional(v.string()),
    pickupPointAddress: v.optional(v.string()),
    fullName: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    address1: v.string(),
    address2: v.optional(v.string()),
    postalCode: v.string(),
    city: v.string(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ url: string; orderId: Id<'shopOrders'> }> => {
    const viewer = await ctx.runQuery(internal.shop.viewerForCheckout, {})
    if (!checkoutReady()) throw new ConvexError('SHOP_CHECKOUT_DISABLED')

    const quote = await ctx.runQuery(internal.shop.checkoutQuote, {
      productSlug: args.productSlug,
      shippingMethod: args.shippingMethod,
    })
    if (!quote) throw new ConvexError('SHOP_PRODUCT_UNKNOWN')
    if (quote.priceOre === null) throw new ConvexError('SHOP_PRICE_MISSING')
    if (quote.shippingPriceOre === null) {
      throw new ConvexError('SHOP_SHIPPING_PRICE_MISSING')
    }

    const method = shippingMethodById(args.shippingMethod)
    if (!method) throw new ConvexError('SHOP_SHIPPING_INVALID')
    if (method.pickup) {
      const pointId = args.pickupPointId?.trim() ?? ''
      if (pointId && !PICKUP_ID_RE.test(pointId)) {
        throw new ConvexError('SHOP_PICKUP_INVALID')
      }
    }
    if (!ZIP_DK_RE.test(args.postalCode.trim())) {
      throw new ConvexError('SHOP_ZIP_INVALID')
    }
    const email = args.email.trim().toLowerCase()
    const fullName = args.fullName.trim()
    if (!fullName || fullName.length > 80) {
      throw new ConvexError('SHOP_NAME_INVALID')
    }
    if (!args.address1.trim() || !args.city.trim()) {
      throw new ConvexError('SHOP_ADDRESS_INVALID')
    }

    const orderId = await ctx.runMutation(internal.shop.insertPendingOrder, {
      profileId: viewer.profileId,
      productSlug: quote.product.slug,
      productName: quote.product.name,
      unitAmountOre: quote.priceOre,
      shippingAmountOre: quote.shippingPriceOre,
      shippingMethod: args.shippingMethod,
      pickupPointId: args.pickupPointId?.trim() || undefined,
      pickupPointName: args.pickupPointName?.trim() || undefined,
      pickupPointAddress: args.pickupPointAddress?.trim() || undefined,
      fullName,
      email,
      phone: args.phone?.trim() || undefined,
      address1: args.address1.trim(),
      address2: args.address2?.trim() || undefined,
      postalCode: args.postalCode.trim(),
      city: args.city.trim(),
      expectedDelivery: quote.expectedDelivery ?? undefined,
    })

    try {
      const session = await createStripeCheckoutSession({
        secretKey: env.STRIPE_SECRET_KEY!.trim(),
        customerEmail: email,
        productName: quote.product.preorder
          ? `${quote.product.name} (forudbestilling)`
          : quote.product.name,
        productDescription: quote.product.preorder
          ? `Forudbestilling. Forventet levering: ${quote.expectedDelivery ?? '2027'}. Prisen er inkl. 25 % moms.`
          : quote.product.summary,
        unitAmountOre: quote.priceOre,
        shippingLabel: quote.shippingLabel,
        shippingAmountOre: quote.shippingPriceOre,
        orderId,
        successUrl: shopPageUrl(
          `/shop/ordre?status=ok&ordre=${encodeURIComponent(orderId)}`,
        ),
        cancelUrl: shopPageUrl('/shop/ordre?status=annulleret'),
        fetchImpl: fetch,
      })

      await ctx.runMutation(internal.shop.attachStripeSession, {
        orderId,
        stripeSessionId: session.id,
      })

      return { url: session.url, orderId }
    } catch (error) {
      await ctx.runMutation(internal.shop.cancelPendingOrder, { orderId })
      if (error instanceof ConvexError) throw error
      throw new ConvexError('STRIPE_SESSION_FAILED')
    }
  },
})

export const adminCreateShipment = action({
  args: {
    orderId: v.id('shopOrders'),
    weightG: v.optional(v.number()),
    testMode: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{
    existing: boolean
    shipmentId: string
    trackingCode: string | null
    emailSent?: boolean
    testMode?: boolean
  }> => {
    const order = await ctx.runQuery(internal.shop.orderForAdmin, {
      orderId: args.orderId,
    })
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (
      !shipmondoEnabled({
        apiUser: env.SHIPMONDO_API_USER,
        apiKey: env.SHIPMONDO_API_KEY,
      })
    ) {
      throw new ConvexError('SHIPMONDO_NOT_CONFIGURED')
    }
    const sender = shopSenderFromEnv({
      name: env.SHOP_SENDER_NAME,
      address1: env.SHOP_SENDER_ADDRESS1,
      postalCode: env.SHOP_SENDER_POSTAL_CODE,
      city: env.SHOP_SENDER_CITY,
      email: env.SHOP_SENDER_EMAIL,
    })
    if (!sender) throw new ConvexError('SHOP_SENDER_MISSING')
    if (!order.email.trim()) {
      throw new ConvexError('SHOP_RECEIVER_EMAIL_REQUIRED')
    }

    const production = isProductionConvex(env.CONVEX_CLOUD_URL)
    if (production && args.testMode === true) {
      throw new ConvexError('SHOP_TESTMODE_FORBIDDEN')
    }
    const testMode = !production
    const claim = `pending:${Date.now()}:${crypto.randomUUID()}`
    const claimed = await ctx.runMutation(internal.shop.claimShipment, {
      orderId: order._id,
      claim,
    })
    if (claimed.existing && claimed.shipmentId) {
      return {
        existing: true,
        shipmentId: claimed.shipmentId,
        trackingCode: order.shipmondoTrackingCode ?? null,
      }
    }

    let created: { shipmentId: string; trackingCode: string | null }
    try {
      created = await createShipmondoShipment({
        apiUser: env.SHIPMONDO_API_USER!.trim(),
        apiKey: env.SHIPMONDO_API_KEY!.trim(),
        sender,
        methodId: order.shippingMethod,
        receiver: {
          name: order.fullName,
          address1: order.address1,
          address2: order.address2,
          postalCode: order.postalCode,
          city: order.city,
          email: order.email.trim(),
          mobile: order.phone,
        },
        pickupPointId: order.pickupPointId,
        weightG: args.weightG ?? 250,
        reference: order._id,
        testMode,
        fetchImpl: fetch,
      })
    } catch (error) {
      await ctx.runMutation(internal.shop.releaseShipmentClaim, {
        orderId: order._id,
        claim,
      })
      if (error instanceof ConvexError) throw error
      throw new ConvexError('SHIPMONDO_SHIPMENT_FAILED')
    }

    await ctx.runMutation(internal.shop.persistShipment, {
      orderId: order._id,
      claim,
      shipmentId: created.shipmentId,
      trackingCode: created.trackingCode ?? undefined,
      emailSent: false,
    })

    let emailSent = false
    if (!testMode) {
      try {
        const mail = shippedMail({
          fullName: order.fullName,
          productName: order.productName,
          shippingLabel: shippingLabelFor(order.shippingMethod),
          trackingCode: created.trackingCode,
          testMode,
        })
        const mailed = await sendShopMail({
          apiKey: env.RESEND_API_KEY,
          from: env.AUTH_EMAIL_FROM,
          to: order.email,
          ...mail,
          idempotencyKey: `shop-shipped-${order._id}`,
          fetchImpl: fetch,
        })
        emailSent = mailed.sent
        if (emailSent) {
          await ctx.runMutation(internal.shop.markShippedEmailSent, {
            orderId: order._id,
          })
        }
      } catch {
        emailSent = false
      }
    }

    return {
      existing: false,
      shipmentId: created.shipmentId,
      trackingCode: created.trackingCode,
      emailSent,
      testMode,
    }
  },
})

export const adminRefund = action({
  args: { orderId: v.id('shopOrders') },
  handler: async (ctx, args): Promise<{ refundId: string }> => {
    const order = await ctx.runQuery(internal.shop.orderForAdmin, {
      orderId: args.orderId,
    })
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (order.status !== 'preordered' && order.status !== 'refunded') {
      throw new ConvexError('SHOP_ORDER_NOT_PREORDERED')
    }
    if (order.shipmondoShipmentId) {
      throw new ConvexError('SHOP_SHIPMENT_STARTED')
    }
    if (
      !stripeWebhookEnabled({
        secretKey: env.STRIPE_SECRET_KEY,
        webhookSecret: env.STRIPE_WEBHOOK_SECRET,
        cloudUrl: env.CONVEX_CLOUD_URL,
      })
    ) {
      throw new ConvexError('SHOP_CHECKOUT_DISABLED')
    }

    const claim = `refund:${Date.now()}:${crypto.randomUUID()}`
    const claimed = await ctx.runMutation(internal.shop.claimRefund, {
      orderId: order._id,
      claim,
    })
    if (claimed.duplicate) {
      return { refundId: order.stripeRefundId ?? 'already-refunded' }
    }
    if (!claimed.paymentIntentId) {
      throw new ConvexError('SHOP_PAYMENT_MISSING')
    }

    let refundId: string
    try {
      const refund = await refundStripePayment({
        secretKey: env.STRIPE_SECRET_KEY!.trim(),
        paymentIntentId: claimed.paymentIntentId,
        idempotencyKey: `shop-refund-${order._id}`,
        fetchImpl: fetch,
      })
      refundId = refund.refundId
    } catch (error) {
      await ctx.runMutation(internal.shop.releaseRefundClaim, {
        orderId: order._id,
        claim,
      })
      if (error instanceof ConvexError) throw error
      throw new ConvexError('STRIPE_REFUND_FAILED')
    }
    await ctx.runMutation(internal.shop.markOrderRefunded, {
      orderId: order._id,
      stripeRefundId: refundId,
    })
    return { refundId }
  },
})

export const sendPreorderConfirmation = internalAction({
  args: {
    orderId: v.id('shopOrders'),
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ sent: boolean }> => {
    const order = await ctx.runQuery(internal.shop.orderById, {
      orderId: args.orderId,
    })
    if (!order || order.status !== 'preordered') return { sent: false }
    if (order.confirmationEmailSentAt) return { sent: true }
    const claim = `mail:${Date.now()}:${crypto.randomUUID()}`
    const claimed = await ctx.runMutation(
      internal.shop.claimConfirmationEmail,
      {
        orderId: order._id,
        claim,
      },
    )
    if (!claimed.send) return { sent: claimed.alreadySent }
    const mail = preorderConfirmationMail({
      fullName: order.fullName,
      productName: order.productName,
      amountOre: order.amountOre,
      expectedDelivery: order.expectedDelivery ?? null,
      shippingLabel: shippingLabelFor(order.shippingMethod),
      pickupPointName: order.pickupPointName ?? null,
    })
    const mailed = await sendShopMail({
      apiKey: env.RESEND_API_KEY,
      from: env.AUTH_EMAIL_FROM,
      to: order.email,
      ...mail,
      idempotencyKey: `shop-confirm-${order._id}`,
      fetchImpl: fetch,
    })
    if (mailed.sent) {
      await ctx.runMutation(internal.shop.markConfirmationEmailSent, {
        orderId: order._id,
        claim,
      })
      return { sent: true }
    }
    await ctx.runMutation(internal.shop.releaseConfirmationEmailClaim, {
      orderId: order._id,
      claim,
    })
    const attempt = args.attempt ?? 0
    if (mailed.retry && attempt < 3) {
      await ctx.scheduler.runAfter(
        60_000,
        internal.shopCheckout.sendPreorderConfirmation,
        { orderId: order._id, attempt: attempt + 1 },
      )
    }
    return { sent: false }
  },
})

export const adminRecoverStaleClaim = action({
  args: { orderId: v.id('shopOrders') },
  handler: async (
    ctx,
    args,
  ): Promise<{ outcome: 'refunded' | 'shipped' | 'released' }> => {
    const order = await ctx.runQuery(internal.shop.orderForAdmin, {
      orderId: args.orderId,
    })
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')

    if (order.stripeRefundClaim) {
      if (!shopClaimIsStale(order.stripeRefundClaim, 'refund:')) {
        throw new ConvexError('SHOP_CLAIM_FRESH')
      }
      const kind = stripeSecretKeyKind(env.STRIPE_SECRET_KEY)
      const keyOk = isProductionConvex(env.CONVEX_CLOUD_URL)
        ? kind === 'live'
        : kind === 'test'
      if (!order.stripePaymentIntentId || !keyOk) {
        throw new ConvexError('SHOP_RECOVERY_REFUSED')
      }
      let lookup: {
        state: 'full' | 'pending' | 'none'
        refundId: string | null
      }
      try {
        lookup = await findStripeFullRefund({
          secretKey: env.STRIPE_SECRET_KEY!.trim(),
          paymentIntentId: order.stripePaymentIntentId,
          amountOre: order.amountOre,
          fetchImpl: fetch,
        })
      } catch {
        throw new ConvexError('SHOP_RECOVERY_REFUSED')
      }
      if (lookup.state === 'pending') {
        throw new ConvexError('SHOP_RECOVERY_REFUSED')
      }
      if (lookup.state === 'full' && lookup.refundId) {
        await ctx.runMutation(internal.shop.markOrderRefunded, {
          orderId: order._id,
          stripeRefundId: lookup.refundId,
        })
        return { outcome: 'refunded' }
      }
      await ctx.runMutation(internal.shop.releaseRefundClaim, {
        orderId: order._id,
        claim: order.stripeRefundClaim,
      })
      return { outcome: 'released' }
    }

    if (order.shipmondoShipmentId?.startsWith('pending:')) {
      if (!shopClaimIsStale(order.shipmondoShipmentId, 'pending:')) {
        throw new ConvexError('SHOP_CLAIM_FRESH')
      }
      if (
        !shipmondoEnabled({
          apiUser: env.SHIPMONDO_API_USER,
          apiKey: env.SHIPMONDO_API_KEY,
        })
      ) {
        throw new ConvexError('SHOP_RECOVERY_REFUSED')
      }
      let found: { shipmentId: string; trackingCode: string | null } | null
      try {
        found = await findShipmondoShipmentByReference({
          apiUser: env.SHIPMONDO_API_USER!.trim(),
          apiKey: env.SHIPMONDO_API_KEY!.trim(),
          reference: order._id,
          fetchImpl: fetch,
        })
      } catch {
        throw new ConvexError('SHOP_RECOVERY_REFUSED')
      }
      if (found) {
        await ctx.runMutation(internal.shop.persistShipment, {
          orderId: order._id,
          claim: order.shipmondoShipmentId,
          shipmentId: found.shipmentId,
          trackingCode: found.trackingCode ?? undefined,
          emailSent: false,
        })
        return { outcome: 'shipped' }
      }
      await ctx.runMutation(internal.shop.releaseShipmentClaim, {
        orderId: order._id,
        claim: order.shipmondoShipmentId,
      })
      return { outcome: 'released' }
    }

    throw new ConvexError('SHOP_RECOVERY_NOTHING')
  },
})

export const cancelStalePendingOrders = internalAction({
  args: {},
  handler: async (ctx): Promise<{ cancelled: number; skipped: number }> => {
    const now = Date.now()
    const pending = await ctx.runQuery(
      internal.shop.pendingOrdersForCleanup,
      {},
    )
    let cancelled = 0
    let skipped = 0
    for (const order of pending) {
      const age = now - order.createdAt
      if (!order.stripeSessionId) {
        if (age <= 15 * 60 * 1000) continue
        const result = await ctx.runMutation(internal.shop.cancelPendingOrder, {
          orderId: order.orderId,
        })
        if (result.cancelled) cancelled += 1
        continue
      }
      if (age <= 25 * 60 * 60 * 1000) continue
      const secretKey = env.STRIPE_SECRET_KEY?.trim()
      if (!secretKey) {
        skipped += 1
        continue
      }
      let session: { status: string; paymentStatus: string }
      try {
        session = await retrieveStripeCheckoutSession({
          secretKey,
          sessionId: order.stripeSessionId,
          fetchImpl: fetch,
        })
      } catch {
        skipped += 1
        continue
      }
      if (!stripeSessionIsExpiredOrUnpaid(session)) {
        skipped += 1
        continue
      }
      const result = await ctx.runMutation(internal.shop.cancelPendingOrder, {
        orderId: order.orderId,
      })
      if (result.cancelled) cancelled += 1
    }
    return { cancelled, skipped }
  },
})
