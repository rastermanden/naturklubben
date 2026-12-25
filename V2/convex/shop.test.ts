// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import { createTestConvex, withAuthUser } from '../test/convexTestAuth'
import { api, internal } from './_generated/api'
import { ConvexError } from 'convex/values'
import {
  createStripeCheckoutSession,
  refundStripePayment,
  stripeCheckoutEnabled,
  verifyStripeSignature,
  hmacSha256Hex,
} from './shopStripe'
import {
  createShipmondoShipment,
  fetchShipmondoLabelPdf,
  shopSenderFromEnv,
} from './shopShipmondo'
import { preorderConfirmationMail } from './shopMail'

function fakeStripeKey(kind: 'test' | 'live'): string {
  return ['sk', kind, 'x'.repeat(24)].join('_')
}

function fakeWebhookSecret(): string {
  return ['whsec', 'x'.repeat(24)].join('_')
}

function setup() {
  return createTestConvex()
}

type Test = ReturnType<typeof setup>

async function seedMember(t: Test, email: string, isAdmin = false) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email })
    const profileId = await ctx.db.insert('profiles', {
      userId,
      fullName: 'Test Medlem',
      isAdmin,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: 1,
    })
    return { userId, profileId }
  })
}

describe('shop interesse og pris', () => {
  it('afviser gæster og lader et medlem markere og fortryde interesse', async () => {
    const t = setup()
    await expect(t.query(api.shop.catalog, {})).rejects.toBeInstanceOf(
      ConvexError,
    )

    const member = await seedMember(t, 'medlem@example.com')
    const asMember = await withAuthUser(t, member.userId)
    const before = await asMember.query(api.shop.catalog, {})
    expect(before.products[0]?.priceOre).toBeNull()
    expect(before.products[0]?.viewerInterested).toBe(false)

    await asMember.mutation(api.shop.setInterest, {
      productSlug: 'meshcore-node-2027',
      interested: true,
    })
    const marked = await asMember.query(api.shop.catalog, {})
    expect(marked.products[0]?.viewerInterested).toBe(true)
    expect(marked.products[0]?.interestCount).toBe(1)

    await asMember.mutation(api.shop.setInterest, {
      productSlug: 'meshcore-node-2027',
      interested: false,
    })
    const undone = await asMember.query(api.shop.catalog, {})
    expect(undone.products[0]?.viewerInterested).toBe(false)
    expect(undone.products[0]?.interestCount).toBe(0)
  })

  it('lader kun admin sætte pris og forventet levering', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    await expect(
      (await withAuthUser(t, member.userId)).mutation(
        api.shop.adminSetProductPrice,
        { productSlug: 'meshcore-node-2027', priceOre: 49900 },
      ),
    ).rejects.toBeInstanceOf(ConvexError)

    const asAdmin = await withAuthUser(t, admin.userId)
    await asAdmin.mutation(api.shop.adminSetProductPrice, {
      productSlug: 'meshcore-node-2027',
      priceOre: 49900,
    })
    await asAdmin.mutation(api.shop.adminSetExpectedDelivery, {
      productSlug: 'meshcore-node-2027',
      expectedDelivery: 'forår 2027',
    })
    const catalog = await asAdmin.query(api.shop.catalog, {})
    expect(catalog.products[0]?.priceOre).toBe(49900)
    expect(catalog.products[0]?.expectedDelivery).toBe('forår 2027')
  })

  it('sætter en betalt ordre til forudbestilt og kan refundere status', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await t.mutation(internal.shop.insertPendingOrder, {
      profileId: member.profileId,
      productSlug: 'meshcore-node-2027',
      productName: 'Naturklubbens egen MeshCore-node',
      unitAmountOre: 49900,
      shippingAmountOre: 3900,
      shippingMethod: 'dao_pickup',
      fullName: 'Test Medlem',
      email: 'medlem@example.com',
      address1: 'Skovvej 1',
      postalCode: '8000',
      city: 'Aarhus',
      expectedDelivery: '2027',
    })
    await t.mutation(internal.shop.attachStripeSession, {
      orderId,
      stripeSessionId: 'cs_test_123',
    })
    const paid = await t.mutation(internal.shop.markOrderPaid, {
      orderId,
      stripeSessionId: 'cs_test_123',
      stripePaymentIntentId: 'pi_test_123',
      amountOre: 53800,
    })
    expect(paid.duplicate).toBe(false)
    const again = await t.mutation(internal.shop.markOrderPaid, {
      orderId,
      stripeSessionId: 'cs_test_123',
      amountOre: 53800,
    })
    expect(again.duplicate).toBe(true)

    const asMember = await withAuthUser(t, member.userId)
    const orders = await asMember.query(api.shop.myOrders, {})
    expect(orders[0]?.status).toBe('preordered')

    await t.mutation(internal.shop.markOrderRefunded, {
      orderId,
      stripeRefundId: 're_test_123',
    })
    const refunded = await asMember.query(api.shop.myOrders, {})
    expect(refunded[0]?.status).toBe('refunded')
  })

  it('lader ikke en annulleret ordre blive forudbestilt', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await t.mutation(internal.shop.insertPendingOrder, {
      profileId: member.profileId,
      productSlug: 'meshcore-node-2027',
      productName: 'Naturklubbens egen MeshCore-node',
      unitAmountOre: 49900,
      shippingAmountOre: 3900,
      shippingMethod: 'dao_pickup',
      fullName: 'Test Medlem',
      email: 'medlem@example.com',
      address1: 'Skovvej 1',
      postalCode: '8000',
      city: 'Aarhus',
      expectedDelivery: '2027',
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, { status: 'cancelled' })
    })
    await expect(
      t.mutation(internal.shop.markOrderPaid, {
        orderId,
        stripeSessionId: 'cs_test_cancelled',
        amountOre: 53800,
      }),
    ).rejects.toBeInstanceOf(ConvexError)
  })
})

describe('stripe og shipmondo med mock', () => {
  it('holder betalt checkout slået fra som standard og kræver live-nøgler kun i prod', () => {
    expect(
      stripeCheckoutEnabled({
        paidCheckoutEnabled: undefined,
        secretKey: fakeStripeKey('test'),
        webhookSecret: fakeWebhookSecret(),
        cloudUrl: 'https://preview.convex.cloud',
      }),
    ).toBe(false)
    expect(
      stripeCheckoutEnabled({
        paidCheckoutEnabled: 'true',
        secretKey: fakeStripeKey('test'),
        webhookSecret: fakeWebhookSecret(),
        cloudUrl: 'https://preview.convex.cloud',
      }),
    ).toBe(true)
    expect(
      stripeCheckoutEnabled({
        paidCheckoutEnabled: 'true',
        secretKey: fakeStripeKey('live'),
        webhookSecret: fakeWebhookSecret(),
        cloudUrl: 'https://preview.convex.cloud',
      }),
    ).toBe(false)
    expect(
      stripeCheckoutEnabled({
        paidCheckoutEnabled: 'true',
        secretKey: fakeStripeKey('test'),
        webhookSecret: fakeWebhookSecret(),
        cloudUrl: 'https://quaint-parakeet-652.convex.cloud',
      }),
    ).toBe(false)
    expect(
      stripeCheckoutEnabled({
        paidCheckoutEnabled: 'true',
        secretKey: fakeStripeKey('live'),
        webhookSecret: fakeWebhookSecret(),
        cloudUrl: 'https://quaint-parakeet-652.convex.cloud',
      }),
    ).toBe(true)
  })

  it('godkender en Stripe-signatur og afviser en forkert', async () => {
    const secret = fakeWebhookSecret()
    const body = '{"ok":true}'
    const timestamp = Math.floor(Date.now() / 1000)
    const sig = await hmacSha256Hex(secret, `${timestamp}.${body}`)
    expect(
      await verifyStripeSignature(
        body,
        `t=${timestamp},v1=${sig}`,
        secret,
        timestamp,
      ),
    ).toBe(true)
    expect(
      await verifyStripeSignature(
        body,
        `t=${timestamp},v1=${'0'.repeat(64)}`,
        secret,
        timestamp,
      ),
    ).toBe(false)
  })

  it('opretter en Checkout-session med kort og MobilePay', async () => {
    const calls: Array<{ url: string; body: string }> = []
    const fetchImpl: typeof fetch = async (url, init) => {
      calls.push({ url: String(url), body: String(init?.body ?? '') })
      return new Response(
        JSON.stringify({
          id: 'cs_test_abc',
          url: 'https://checkout.stripe.com/c/pay/cs_test_abc',
        }),
        { status: 200 },
      )
    }
    const session = await createStripeCheckoutSession({
      secretKey: fakeStripeKey('test'),
      customerEmail: 'medlem@example.com',
      productName: 'Naturklubbens egen MeshCore-node (forudbestilling)',
      productDescription: 'Forudbestilling. Forventet levering: 2027.',
      unitAmountOre: 49900,
      shippingLabel: 'DAO pakkeshop',
      shippingAmountOre: 3900,
      orderId: 'order123',
      successUrl: 'https://naturklubben.dk/shop/ordre?status=ok',
      cancelUrl: 'https://naturklubben.dk/shop/ordre?status=annulleret',
      fetchImpl,
    })
    expect(session.id).toBe('cs_test_abc')
    expect(calls[0]?.body).toContain('payment_method_types%5B1%5D=mobilepay')
    expect(calls[0]?.body).toContain('mode=payment')
  })

  it('refunderer via Stripe med payment_intent', async () => {
    const fetchImpl: typeof fetch = async (_url, init) => {
      expect(String(init?.body)).toContain('payment_intent=pi_test_123')
      return new Response(JSON.stringify({ id: 're_test_123' }), {
        status: 200,
      })
    }
    const refund = await refundStripePayment({
      secretKey: fakeStripeKey('test'),
      paymentIntentId: 'pi_test_123',
      fetchImpl,
    })
    expect(refund.refundId).toBe('re_test_123')
  })

  it('kræver modtagerens e-mail ved DAO og sender den med', async () => {
    const sender = shopSenderFromEnv({
      name: 'Naturklubben',
      address1: 'Skovvej 1',
      postalCode: '8000',
      city: 'Aarhus',
      email: 'shop@example.com',
    })
    expect(sender).not.toBeNull()
    let posted = ''
    const fetchImpl: typeof fetch = async (_url, init) => {
      posted = String(init?.body ?? '')
      return new Response(JSON.stringify({ id: 42, pkg_no: 'DAO123' }), {
        status: 200,
      })
    }
    await expect(
      createShipmondoShipment({
        apiUser: 'user',
        apiKey: 'key',
        sender: sender!,
        methodId: 'dao_pickup',
        receiver: {
          name: 'Test',
          address1: 'Skovvej 1',
          postalCode: '8000',
          city: 'Aarhus',
          email: '',
        },
        weightG: 250,
        reference: 'ordre',
        testMode: true,
        fetchImpl,
      }),
    ).rejects.toThrow('SHOP_RECEIVER_EMAIL_REQUIRED')

    const created = await createShipmondoShipment({
      apiUser: 'user',
      apiKey: 'key',
      sender: sender!,
      methodId: 'dao_pickup',
      receiver: {
        name: 'Test',
        address1: 'Skovvej 1',
        postalCode: '8000',
        city: 'Aarhus',
        email: 'medlem@example.com',
      },
      pickupPointId: 'dao-1',
      weightG: 250,
      reference: 'ordre',
      testMode: true,
      fetchImpl,
    })
    expect(created.shipmentId).toBe('42')
    expect(posted).toContain('medlem@example.com')
    expect(posted).toContain('EMAIL_NT')
    expect(posted).toContain('DAO_STS')
    expect(posted).not.toContain('DAO_STO')
  })

  it('fejler ikke når Shipmondo testtilstand ikke giver en label-PDF', async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(JSON.stringify([]), { status: 200 })
    await expect(
      fetchShipmondoLabelPdf({
        apiUser: 'user',
        apiKey: 'key',
        shipmentId: '42',
        testMode: true,
        fetchImpl,
      }),
    ).resolves.toBeNull()
    await expect(
      fetchShipmondoLabelPdf({
        apiUser: 'user',
        apiKey: 'key',
        shipmentId: '42',
        testMode: false,
        fetchImpl,
      }),
    ).rejects.toThrow('SHIPMONDO_LABEL_MISSING')
  })

  it('skriver i bekræftelsen at det er en forudbestilling', () => {
    const mail = preorderConfirmationMail({
      fullName: 'Test Medlem',
      productName: 'Naturklubbens egen MeshCore-node',
      amountOre: 53800,
      expectedDelivery: '2027',
      shippingLabel: 'DAO pakkeshop',
      pickupPointName: 'Brugsen',
    })
    expect(mail.subject).toContain('Forudbestilling')
    expect(mail.text).toContain('forudbestilling')
    expect(mail.text).toContain('2027')
    expect(mail.text).toContain('hele beløbet nu')
  })
})
