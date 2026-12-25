import { defineTable } from 'convex/server'
import { v } from 'convex/values'

/**
 * Klubshoppen: interesse, priser sat af admin, og ordrer.
 *
 * Produktteksterne ligger i `convex/shopCatalog.ts`, så et nyt produkt kan
 * tilføjes uden en ny tabel. Prisen ligger her, fordi admin skal kunne sætte
 * den, når den er kendt. Uden pris kan man kun sige, at man er interesseret.
 *
 * En ordre gemmer navn, e-mail og leveringsadresse, fordi pakken skal kunne
 * sendes. Ved kontosletning anonymiseres de felter. Selve købet bliver stående
 * som klubbens ordrehistorik.
 */

export const shippingMethodValidator = v.union(
  v.literal('dao_pickup'),
  v.literal('gls_pickup'),
  v.literal('postnord_home'),
)

export const shopOrderStatusValidator = v.union(
  v.literal('pending'),
  v.literal('preordered'),
  v.literal('shipped'),
  v.literal('refunded'),
  v.literal('cancelled'),
)

export const shopTables = {
  shopInterest: defineTable({
    profileId: v.id('profiles'),
    productSlug: v.string(),
    createdAt: v.number(),
  })
    .index('by_profile_and_product', ['profileId', 'productSlug'])
    .index('by_product', ['productSlug'])
    .index('by_profile', ['profileId']),

  shopInterestCounts: defineTable({
    productSlug: v.string(),
    count: v.number(),
  }).index('by_product', ['productSlug']),

  shopProductSettings: defineTable({
    productSlug: v.string(),
    /** Pris i øre inkl. moms. Mangler feltet, vises «Pris kommer». */
    priceOre: v.optional(v.number()),
    /** Forventet levering, fx «2027». Admin kan rette teksten. */
    expectedDelivery: v.optional(v.string()),
    updatedAt: v.number(),
  }).index('by_product', ['productSlug']),

  shopShippingSettings: defineTable({
    method: shippingMethodValidator,
    /** Fragtpris i øre inkl. moms. Mangler feltet, kan den fragttype ikke købes. */
    priceOre: v.optional(v.number()),
    updatedAt: v.number(),
  }).index('by_method', ['method']),

  shopOrders: defineTable({
    profileId: v.optional(v.id('profiles')),
    productSlug: v.string(),
    productName: v.string(),
    quantity: v.number(),
    unitAmountOre: v.number(),
    shippingAmountOre: v.number(),
    amountOre: v.number(),
    currency: v.literal('dkk'),
    status: shopOrderStatusValidator,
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
    stripeSessionId: v.optional(v.string()),
    stripePaymentIntentId: v.optional(v.string()),
    stripeRefundClaim: v.optional(v.string()),
    shipmondoShipmentId: v.optional(v.string()),
    shipmondoTrackingCode: v.optional(v.string()),
    shippedEmailSentAt: v.optional(v.number()),
    confirmationEmailSentAt: v.optional(v.number()),
    confirmationEmailClaim: v.optional(v.string()),
    stripeRefundId: v.optional(v.string()),
    expectedDelivery: v.optional(v.string()),
    paidAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index('by_profile', ['profileId'])
    .index('by_status', ['status'])
    .index('by_stripe_session', ['stripeSessionId'])
    .index('by_stripe_payment_intent', ['stripePaymentIntentId'])
    .index('by_created', ['createdAt']),
}
