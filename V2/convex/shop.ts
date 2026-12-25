import { ConvexError, v } from 'convex/values'
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from './_generated/server'
import { internal } from './_generated/api'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { requireAdmin, requireProfile, requireWritableProfile } from './authz'
import { SHOP_PRODUCTS, shopProductBySlug } from './shopCatalog'
import {
  SHIPPING_METHODS,
  shippingMethodById,
  type ShippingMethodId,
} from './shopShipping'
import { shippingMethodValidator } from './tables/shop'

const MAX_ORDERS = 100
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
export const SHOP_CLAIM_TTL_MS = 10 * 60 * 1000

export function shopClaimIsStale(
  claim: string | undefined,
  prefix: 'pending:' | 'refund:' | 'mail:',
  now = Date.now(),
): boolean {
  if (!claim?.startsWith(prefix)) return false
  const stamp = Number(claim.slice(prefix.length).split(':')[0])
  if (!Number.isFinite(stamp)) return true
  return now - stamp > SHOP_CLAIM_TTL_MS
}

export async function shopBlocksDeletion(
  ctx: QueryCtx,
  profileId: Id<'profiles'>,
): Promise<boolean> {
  const orders = await ctx.db
    .query('shopOrders')
    .withIndex('by_profile', (q) => q.eq('profileId', profileId))
    .collect()
  return orders.some(
    (order) =>
      order.status === 'preordered' ||
      (order.status === 'pending' && Boolean(order.stripeSessionId)),
  )
}

async function anonymizeShopOrder(ctx: MutationCtx, order: Doc<'shopOrders'>) {
  await ctx.db.patch(order._id, {
    profileId: undefined,
    fullName: 'Tidligere medlem',
    email: '',
    phone: undefined,
    address1: '',
    address2: undefined,
    postalCode: '',
    city: '',
    pickupPointId: undefined,
    pickupPointName: undefined,
    pickupPointAddress: undefined,
  })
}

async function profileGoneOrReserved(
  ctx: MutationCtx,
  profileId: Id<'profiles'> | undefined,
): Promise<boolean> {
  if (!profileId) return true
  const profile = await ctx.db.get(profileId)
  return profile === null || profile.deletionReservedAt !== undefined
}

async function interestCount(
  ctx: QueryCtx,
  productSlug: string,
): Promise<number> {
  const row = await ctx.db
    .query('shopInterestCounts')
    .withIndex('by_product', (q) => q.eq('productSlug', productSlug))
    .unique()
  return row?.count ?? 0
}

async function productSettings(ctx: QueryCtx, productSlug: string) {
  return await ctx.db
    .query('shopProductSettings')
    .withIndex('by_product', (q) => q.eq('productSlug', productSlug))
    .unique()
}

async function productPriceOre(
  ctx: QueryCtx,
  productSlug: string,
): Promise<number | null> {
  const row = await productSettings(ctx, productSlug)
  return row?.priceOre ?? null
}

async function productExpectedDelivery(
  ctx: QueryCtx,
  productSlug: string,
  fallback: string | null,
): Promise<string | null> {
  const row = await productSettings(ctx, productSlug)
  const custom = row?.expectedDelivery?.trim()
  if (custom) return custom
  return fallback
}

async function shippingPriceOre(
  ctx: QueryCtx,
  method: ShippingMethodId,
): Promise<number | null> {
  const row = await ctx.db
    .query('shopShippingSettings')
    .withIndex('by_method', (q) => q.eq('method', method))
    .unique()
  return row?.priceOre ?? null
}

function publicOrder(order: Doc<'shopOrders'>) {
  return {
    id: order._id,
    productSlug: order.productSlug,
    productName: order.productName,
    quantity: order.quantity,
    amountOre: order.amountOre,
    shippingAmountOre: order.shippingAmountOre,
    status: order.status,
    shippingMethod: order.shippingMethod,
    pickupPointName: order.pickupPointName ?? null,
    createdAt: order.createdAt,
    paidAt: order.paidAt ?? null,
    trackingCode: order.shipmondoTrackingCode ?? null,
    expectedDelivery: order.expectedDelivery ?? null,
  }
}

export const catalog = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx)
    const products = []
    for (const product of SHOP_PRODUCTS) {
      const interested = await ctx.db
        .query('shopInterest')
        .withIndex('by_profile_and_product', (q) =>
          q.eq('profileId', profile._id).eq('productSlug', product.slug),
        )
        .unique()
      products.push({
        ...product,
        priceOre: await productPriceOre(ctx, product.slug),
        expectedDelivery: await productExpectedDelivery(
          ctx,
          product.slug,
          product.defaultExpectedDelivery,
        ),
        interestCount: await interestCount(ctx, product.slug),
        viewerInterested: interested !== null,
      })
    }
    const shipping = []
    for (const method of SHIPPING_METHODS) {
      shipping.push({
        id: method.id,
        label: method.label,
        pickup: method.pickup,
        carrier: method.carrier,
        isDefault: method.isDefault,
        priceOre: await shippingPriceOre(ctx, method.id),
      })
    }
    return { products, shipping }
  },
})

export const setInterest = mutation({
  args: { productSlug: v.string(), interested: v.boolean() },
  handler: async (ctx, args) => {
    const profile = await requireWritableProfile(ctx)
    if (!shopProductBySlug(args.productSlug)) {
      throw new ConvexError('SHOP_PRODUCT_UNKNOWN')
    }
    const existing = await ctx.db
      .query('shopInterest')
      .withIndex('by_profile_and_product', (q) =>
        q.eq('profileId', profile._id).eq('productSlug', args.productSlug),
      )
      .unique()
    const countRow = await ctx.db
      .query('shopInterestCounts')
      .withIndex('by_product', (q) => q.eq('productSlug', args.productSlug))
      .unique()

    if (args.interested) {
      if (existing) return { interested: true }
      await ctx.db.insert('shopInterest', {
        profileId: profile._id,
        productSlug: args.productSlug,
        createdAt: Date.now(),
      })
      if (countRow) {
        await ctx.db.patch(countRow._id, { count: countRow.count + 1 })
      } else {
        await ctx.db.insert('shopInterestCounts', {
          productSlug: args.productSlug,
          count: 1,
        })
      }
      return { interested: true }
    }

    if (!existing) return { interested: false }
    await ctx.db.delete(existing._id)
    if (countRow) {
      await ctx.db.patch(countRow._id, {
        count: Math.max(0, countRow.count - 1),
      })
    }
    return { interested: false }
  },
})

export const myOrders = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireProfile(ctx)
    const orders = await ctx.db
      .query('shopOrders')
      .withIndex('by_profile', (q) => q.eq('profileId', profile._id))
      .order('desc')
      .take(MAX_ORDERS)
    return orders.map(publicOrder)
  },
})

export const adminCatalog = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx)
    const products = []
    for (const product of SHOP_PRODUCTS) {
      products.push({
        slug: product.slug,
        name: product.name,
        priceOre: await productPriceOre(ctx, product.slug),
        expectedDelivery: await productExpectedDelivery(
          ctx,
          product.slug,
          product.defaultExpectedDelivery,
        ),
      })
    }
    const shipping = []
    for (const method of SHIPPING_METHODS) {
      shipping.push({
        id: method.id,
        label: method.label,
        priceOre: await shippingPriceOre(ctx, method.id),
      })
    }
    return { products, shipping }
  },
})

export const adminSetProductPrice = mutation({
  args: {
    productSlug: v.string(),
    priceOre: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx)
    if (!shopProductBySlug(args.productSlug)) {
      throw new ConvexError('SHOP_PRODUCT_UNKNOWN')
    }
    if (
      args.priceOre !== null &&
      (!Number.isInteger(args.priceOre) ||
        args.priceOre < 100 ||
        args.priceOre > 10_000_000)
    ) {
      throw new ConvexError('SHOP_PRICE_INVALID')
    }
    const existing = await ctx.db
      .query('shopProductSettings')
      .withIndex('by_product', (q) => q.eq('productSlug', args.productSlug))
      .unique()
    const priceOre = args.priceOre === null ? undefined : args.priceOre
    if (existing) {
      await ctx.db.patch(existing._id, { priceOre, updatedAt: Date.now() })
    } else {
      await ctx.db.insert('shopProductSettings', {
        productSlug: args.productSlug,
        priceOre,
        updatedAt: Date.now(),
      })
    }
    return null
  },
})

export const adminSetExpectedDelivery = mutation({
  args: {
    productSlug: v.string(),
    expectedDelivery: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx)
    if (!shopProductBySlug(args.productSlug)) {
      throw new ConvexError('SHOP_PRODUCT_UNKNOWN')
    }
    const expectedDelivery = args.expectedDelivery.trim()
    if (expectedDelivery.length < 1 || expectedDelivery.length > 80) {
      throw new ConvexError('SHOP_DELIVERY_INVALID')
    }
    const existing = await ctx.db
      .query('shopProductSettings')
      .withIndex('by_product', (q) => q.eq('productSlug', args.productSlug))
      .unique()
    if (existing) {
      await ctx.db.patch(existing._id, {
        expectedDelivery,
        updatedAt: Date.now(),
      })
    } else {
      await ctx.db.insert('shopProductSettings', {
        productSlug: args.productSlug,
        expectedDelivery,
        updatedAt: Date.now(),
      })
    }
    return null
  },
})

export const adminSetShippingPrice = mutation({
  args: {
    method: shippingMethodValidator,
    priceOre: v.union(v.number(), v.null()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx)
    if (
      args.priceOre !== null &&
      (!Number.isInteger(args.priceOre) ||
        args.priceOre < 0 ||
        args.priceOre > 1_000_000)
    ) {
      throw new ConvexError('SHOP_PRICE_INVALID')
    }
    const existing = await ctx.db
      .query('shopShippingSettings')
      .withIndex('by_method', (q) => q.eq('method', args.method))
      .unique()
    const priceOre = args.priceOre === null ? undefined : args.priceOre
    if (existing) {
      await ctx.db.patch(existing._id, { priceOre, updatedAt: Date.now() })
    } else {
      await ctx.db.insert('shopShippingSettings', {
        method: args.method,
        priceOre,
        updatedAt: Date.now(),
      })
    }
    return null
  },
})

export const adminOrders = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx)
    const orders = await ctx.db
      .query('shopOrders')
      .withIndex('by_created')
      .order('desc')
      .take(MAX_ORDERS)
    return orders.map((order) => ({
      ...publicOrder(order),
      fullName: order.fullName,
      email: order.email,
      phone: order.phone ?? null,
      address1: order.address1,
      address2: order.address2 ?? null,
      postalCode: order.postalCode,
      city: order.city,
      pickupPointId: order.pickupPointId ?? null,
      pickupPointAddress: order.pickupPointAddress ?? null,
      shipmentId: order.shipmondoShipmentId ?? null,
    }))
  },
})

export const viewerForCheckout = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profile = await requireWritableProfile(ctx)
    const user = await ctx.db.get(profile.userId)
    return {
      profileId: profile._id,
      fullName: profile.fullName ?? '',
      email: typeof user?.email === 'string' ? user.email : '',
    }
  },
})

export const checkoutQuote = internalQuery({
  args: {
    productSlug: v.string(),
    shippingMethod: shippingMethodValidator,
  },
  handler: async (ctx, args) => {
    const product = shopProductBySlug(args.productSlug)
    if (!product) return null
    const method = shippingMethodById(args.shippingMethod)
    if (!method) return null
    return {
      product,
      priceOre: await productPriceOre(ctx, product.slug),
      expectedDelivery: await productExpectedDelivery(
        ctx,
        product.slug,
        product.defaultExpectedDelivery,
      ),
      shippingPriceOre: await shippingPriceOre(ctx, method.id),
      shippingLabel: method.label,
      pickup: method.pickup,
    }
  },
})

export const insertPendingOrder = internalMutation({
  args: {
    profileId: v.id('profiles'),
    productSlug: v.string(),
    productName: v.string(),
    unitAmountOre: v.number(),
    shippingAmountOre: v.number(),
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
    expectedDelivery: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    if (!EMAIL_RE.test(args.email)) {
      throw new ConvexError('SHOP_EMAIL_INVALID')
    }
    return await ctx.db.insert('shopOrders', {
      profileId: args.profileId,
      productSlug: args.productSlug,
      productName: args.productName,
      quantity: 1,
      unitAmountOre: args.unitAmountOre,
      shippingAmountOre: args.shippingAmountOre,
      amountOre: args.unitAmountOre + args.shippingAmountOre,
      currency: 'dkk',
      status: 'pending',
      shippingMethod: args.shippingMethod,
      pickupPointId: args.pickupPointId,
      pickupPointName: args.pickupPointName,
      pickupPointAddress: args.pickupPointAddress,
      fullName: args.fullName,
      email: args.email,
      phone: args.phone,
      address1: args.address1,
      address2: args.address2,
      postalCode: args.postalCode,
      city: args.city,
      expectedDelivery: args.expectedDelivery,
      createdAt: Date.now(),
    })
  },
})

export const attachStripeSession = internalMutation({
  args: {
    orderId: v.id('shopOrders'),
    stripeSessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order || order.status !== 'pending') {
      throw new ConvexError('SHOP_ORDER_MISSING')
    }
    await ctx.db.patch(args.orderId, { stripeSessionId: args.stripeSessionId })
    return null
  },
})

export const markOrderPaid = internalMutation({
  args: {
    orderId: v.string(),
    stripeSessionId: v.string(),
    stripePaymentIntentId: v.optional(v.string()),
    amountOre: v.number(),
    currency: v.string(),
  },
  handler: async (ctx, args) => {
    const bySession = await ctx.db
      .query('shopOrders')
      .withIndex('by_stripe_session', (q) =>
        q.eq('stripeSessionId', args.stripeSessionId),
      )
      .unique()
    if (
      bySession?.status === 'preordered' ||
      bySession?.status === 'shipped' ||
      bySession?.status === 'refunded'
    ) {
      return { duplicate: true, orderId: bySession._id }
    }
    const orderId = ctx.db.normalizeId('shopOrders', args.orderId)
    if (orderId === null) throw new ConvexError('SHOP_ORDER_MISSING')
    const order = await ctx.db.get(orderId)
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (
      order.status === 'preordered' ||
      order.status === 'shipped' ||
      order.status === 'refunded'
    ) {
      return { duplicate: true, orderId: order._id }
    }
    if (order.status !== 'pending') {
      throw new ConvexError('SHOP_ORDER_NOT_PENDING')
    }
    if (args.currency !== 'dkk' || order.currency !== 'dkk') {
      throw new ConvexError('SHOP_CURRENCY_MISMATCH')
    }
    if (order.amountOre !== args.amountOre) {
      throw new ConvexError('SHOP_AMOUNT_MISMATCH')
    }
    if (
      order.stripeSessionId &&
      order.stripeSessionId !== args.stripeSessionId
    ) {
      throw new ConvexError('SHOP_SESSION_MISMATCH')
    }
    await ctx.db.patch(order._id, {
      status: 'preordered',
      stripeSessionId: args.stripeSessionId,
      stripePaymentIntentId: args.stripePaymentIntentId,
      paidAt: Date.now(),
    })
    await ctx.scheduler.runAfter(
      0,
      internal.shopCheckout.sendPreorderConfirmation,
      { orderId: order._id },
    )
    if (await profileGoneOrReserved(ctx, order.profileId)) {
      const paid = await ctx.db.get(order._id)
      if (paid) await anonymizeShopOrder(ctx, paid)
    }
    return { duplicate: false, orderId: order._id }
  },
})

export const cancelPendingOrder = internalMutation({
  args: {
    orderId: v.optional(v.id('shopOrders')),
    stripeSessionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const sessionId = args.stripeSessionId
    const order = sessionId
      ? await ctx.db
          .query('shopOrders')
          .withIndex('by_stripe_session', (q) =>
            q.eq('stripeSessionId', sessionId),
          )
          .unique()
      : args.orderId
        ? await ctx.db.get(args.orderId)
        : null
    if (!order || order.status !== 'pending') return { cancelled: false }
    await ctx.db.patch(order._id, { status: 'cancelled' })
    if (await profileGoneOrReserved(ctx, order.profileId)) {
      const cancelled = await ctx.db.get(order._id)
      if (cancelled) await anonymizeShopOrder(ctx, cancelled)
    }
    return { cancelled: true }
  },
})

export const claimConfirmationEmail = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order || order.status !== 'preordered') {
      return { send: false, alreadySent: false }
    }
    if (order.confirmationEmailSentAt) {
      return { send: false, alreadySent: true }
    }
    if (
      order.confirmationEmailClaim &&
      order.confirmationEmailClaim !== args.claim &&
      !shopClaimIsStale(order.confirmationEmailClaim, 'mail:')
    ) {
      return { send: false, alreadySent: false }
    }
    await ctx.db.patch(order._id, { confirmationEmailClaim: args.claim })
    return { send: true, alreadySent: false }
  },
})

export const markConfirmationEmailSent = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order || order.confirmationEmailClaim !== args.claim) return null
    await ctx.db.patch(order._id, {
      confirmationEmailSentAt: Date.now(),
      confirmationEmailClaim: undefined,
    })
    return null
  },
})

export const releaseConfirmationEmailClaim = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (order?.confirmationEmailClaim === args.claim) {
      await ctx.db.patch(order._id, { confirmationEmailClaim: undefined })
    }
    return null
  },
})

export const markShippedEmailSent = internalMutation({
  args: { orderId: v.id('shopOrders') },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order || order.status !== 'shipped') return null
    await ctx.db.patch(order._id, { shippedEmailSentAt: Date.now() })
    return null
  },
})

export const markOrderRefunded = internalMutation({
  args: {
    orderId: v.id('shopOrders'),
    stripeRefundId: v.string(),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (order.status === 'refunded') {
      return { duplicate: true }
    }
    if (order.status !== 'preordered' && order.status !== 'shipped') {
      throw new ConvexError('SHOP_ORDER_NOT_PREORDERED')
    }
    await ctx.db.patch(order._id, {
      status: 'refunded',
      stripeRefundId: args.stripeRefundId,
      stripeRefundClaim: undefined,
    })
    if (await profileGoneOrReserved(ctx, order.profileId)) {
      const refunded = await ctx.db.get(order._id)
      if (refunded) await anonymizeShopOrder(ctx, refunded)
    }
    return { duplicate: false }
  },
})

export const claimRefund = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (order.status === 'refunded') {
      return { duplicate: true, paymentIntentId: order.stripePaymentIntentId }
    }
    if (order.status !== 'preordered') {
      throw new ConvexError('SHOP_ORDER_NOT_PREORDERED')
    }
    if (order.shipmondoShipmentId) {
      throw new ConvexError('SHOP_SHIPMENT_STARTED')
    }
    if (
      order.stripeRefundClaim &&
      order.stripeRefundClaim !== args.claim &&
      !shopClaimIsStale(order.stripeRefundClaim, 'refund:')
    ) {
      throw new ConvexError('SHOP_REFUND_PENDING')
    }
    if (!order.stripePaymentIntentId) {
      throw new ConvexError('SHOP_PAYMENT_MISSING')
    }
    await ctx.db.patch(order._id, { stripeRefundClaim: args.claim })
    return {
      duplicate: false,
      paymentIntentId: order.stripePaymentIntentId,
    }
  },
})

export const releaseRefundClaim = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (order?.stripeRefundClaim === args.claim) {
      await ctx.db.patch(order._id, { stripeRefundClaim: undefined })
    }
    return null
  },
})

export const orderByPaymentIntent = internalQuery({
  args: { paymentIntentId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('shopOrders')
      .withIndex('by_stripe_payment_intent', (q) =>
        q.eq('stripePaymentIntentId', args.paymentIntentId),
      )
      .unique()
  },
})

export const memberHasBlockingShopOrder = internalQuery({
  args: { profileId: v.id('profiles') },
  handler: async (ctx, args) => {
    return await shopBlocksDeletion(ctx, args.profileId)
  },
})

export const orderForAdmin = internalQuery({
  args: { orderId: v.id('shopOrders') },
  handler: async (ctx, args) => {
    await requireAdmin(ctx)
    return await ctx.db.get(args.orderId)
  },
})

export const orderById = internalQuery({
  args: { orderId: v.id('shopOrders') },
  handler: async (ctx, args) => {
    return await ctx.db.get(args.orderId)
  },
})

export const claimShipment = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order) throw new ConvexError('SHOP_ORDER_MISSING')
    if (
      order.stripeRefundClaim &&
      !shopClaimIsStale(order.stripeRefundClaim, 'refund:')
    ) {
      throw new ConvexError('SHOP_REFUND_PENDING')
    }
    if (order.status !== 'preordered' && order.status !== 'shipped') {
      throw new ConvexError('SHOP_ORDER_NOT_PREORDERED')
    }
    if (
      order.shipmondoShipmentId?.startsWith('pending:') &&
      !shopClaimIsStale(order.shipmondoShipmentId, 'pending:')
    ) {
      throw new ConvexError('SHOP_SHIPMENT_PENDING')
    }
    if (
      order.shipmondoShipmentId &&
      !order.shipmondoShipmentId.startsWith('pending:')
    ) {
      return { existing: true, shipmentId: order.shipmondoShipmentId }
    }
    await ctx.db.patch(order._id, { shipmondoShipmentId: args.claim })
    return { existing: false, shipmentId: null }
  },
})

export const releaseStaleClaims = internalMutation({
  args: { orderId: v.id('shopOrders') },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order) return false
    const patch: {
      shipmondoShipmentId?: undefined
      stripeRefundClaim?: undefined
    } = {}
    if (shopClaimIsStale(order.shipmondoShipmentId, 'pending:')) {
      patch.shipmondoShipmentId = undefined
    }
    if (shopClaimIsStale(order.stripeRefundClaim, 'refund:')) {
      patch.stripeRefundClaim = undefined
    }
    if (Object.keys(patch).length === 0) return false
    await ctx.db.patch(order._id, patch)
    return true
  },
})

export const releaseShipmentClaim = internalMutation({
  args: { orderId: v.id('shopOrders'), claim: v.string() },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (order?.shipmondoShipmentId === args.claim) {
      await ctx.db.patch(order._id, { shipmondoShipmentId: undefined })
    }
    return null
  },
})

export const persistShipment = internalMutation({
  args: {
    orderId: v.id('shopOrders'),
    claim: v.string(),
    shipmentId: v.string(),
    trackingCode: v.optional(v.string()),
    emailSent: v.boolean(),
  },
  handler: async (ctx, args) => {
    const order = await ctx.db.get(args.orderId)
    if (!order || order.shipmondoShipmentId !== args.claim) {
      throw new ConvexError('SHOP_SHIPMENT_CLAIM_LOST')
    }
    if (order.status !== 'preordered') {
      throw new ConvexError('SHOP_ORDER_NOT_PREORDERED')
    }
    await ctx.db.patch(order._id, {
      status: 'shipped',
      shipmondoShipmentId: args.shipmentId,
      shipmondoTrackingCode: args.trackingCode,
      shippedEmailSentAt: args.emailSent ? Date.now() : undefined,
    })
    if (await profileGoneOrReserved(ctx, order.profileId)) {
      const shipped = await ctx.db.get(order._id)
      if (shipped) await anonymizeShopOrder(ctx, shipped)
    }
    return null
  },
})

export async function clearMemberShop(
  ctx: MutationCtx,
  profileId: Id<'profiles'>,
) {
  const interests = await ctx.db
    .query('shopInterest')
    .withIndex('by_profile', (q) => q.eq('profileId', profileId))
    .collect()
  for (const interest of interests) {
    await ctx.db.delete(interest._id)
    const countRow = await ctx.db
      .query('shopInterestCounts')
      .withIndex('by_product', (q) => q.eq('productSlug', interest.productSlug))
      .unique()
    if (countRow) {
      await ctx.db.patch(countRow._id, {
        count: Math.max(0, countRow.count - 1),
      })
    }
  }

  const orders = await ctx.db
    .query('shopOrders')
    .withIndex('by_profile', (q) => q.eq('profileId', profileId))
    .collect()
  for (const order of orders) {
    if (
      order.status === 'preordered' ||
      (order.status === 'pending' && order.stripeSessionId)
    ) {
      continue
    }
    if (order.status === 'pending' || order.status === 'cancelled') {
      await ctx.db.delete(order._id)
      continue
    }
    await anonymizeShopOrder(ctx, order)
  }
}

export async function exportMemberShop(
  ctx: QueryCtx,
  profileId: Id<'profiles'>,
) {
  const interests = await ctx.db
    .query('shopInterest')
    .withIndex('by_profile', (q) => q.eq('profileId', profileId))
    .collect()
  const orders = await ctx.db
    .query('shopOrders')
    .withIndex('by_profile', (q) => q.eq('profileId', profileId))
    .collect()
  return {
    shopInterest: interests.map((row) => ({
      productSlug: row.productSlug,
      createdAt: row.createdAt,
    })),
    shopOrders: orders.map((order) => ({
      productSlug: order.productSlug,
      productName: order.productName,
      amountOre: order.amountOre,
      status: order.status,
      shippingMethod: order.shippingMethod,
      fullName: order.fullName,
      email: order.email,
      phone: order.phone ?? null,
      address1: order.address1,
      address2: order.address2 ?? null,
      postalCode: order.postalCode,
      city: order.city,
      pickupPointId: order.pickupPointId ?? null,
      pickupPointName: order.pickupPointName ?? null,
      pickupPointAddress: order.pickupPointAddress ?? null,
      expectedDelivery: order.expectedDelivery ?? null,
      trackingCode: order.shipmondoTrackingCode ?? null,
      paidAt: order.paidAt ?? null,
      createdAt: order.createdAt,
    })),
  }
}
