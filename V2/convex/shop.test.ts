// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestConvex, testEnv, withAuthUser } from '../test/convexTestAuth'
import { api, internal } from './_generated/api'
import { ConvexError } from 'convex/values'
import { ACCOUNT_DELETION_CONFIRMATION } from './account'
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
  findShipmondoShipmentByReference,
  shopSenderFromEnv,
} from './shopShipmondo'
import { preorderConfirmationMail } from './shopMail'

function fakeStripeKey(kind: 'test' | 'live'): string {
  return ['sk', kind, 'x'.repeat(24)].join('_')
}

function fakeWebhookSecret(): string {
  return ['whsec', 'x'.repeat(24)].join('_')
}

const SHOP_ENV_KEYS = [
  'PAID_CHECKOUT_ENABLED',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'CONVEX_CLOUD_URL',
  'SHIPMONDO_API_USER',
  'SHIPMONDO_API_KEY',
  'SHOP_SENDER_NAME',
  'SHOP_SENDER_ADDRESS1',
  'SHOP_SENDER_POSTAL_CODE',
  'SHOP_SENDER_CITY',
  'SHOP_SENDER_EMAIL',
  'RESEND_API_KEY',
  'AUTH_EMAIL_FROM',
] as const

let savedShopEnv: Record<string, string | undefined> = {}

function setup() {
  return createTestConvex()
}

beforeEach(() => {
  const env = testEnv()
  savedShopEnv = {}
  for (const key of SHOP_ENV_KEYS) {
    savedShopEnv[key] = env[key]
    delete env[key]
  }
  env.CONVEX_CLOUD_URL = 'https://preview.convex.cloud'
  vi.stubGlobal('fetch', async () => {
    throw new Error('unexpected network')
  })
})

afterEach(() => {
  const env = testEnv()
  for (const key of SHOP_ENV_KEYS) {
    if (savedShopEnv[key] === undefined) delete env[key]
    else env[key] = savedShopEnv[key]
  }
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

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
      currency: 'dkk',
    })
    expect(paid.duplicate).toBe(false)
    const again = await t.mutation(internal.shop.markOrderPaid, {
      orderId,
      stripeSessionId: 'cs_test_123',
      amountOre: 53800,
      currency: 'dkk',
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
        currency: 'dkk',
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
    expect(calls[0]?.body).not.toContain('shipping_address_collection')
    expect(calls[0]?.body).not.toContain('phone_number_collection')
  })

  it('refunderer via Stripe med payment_intent', async () => {
    const fetchImpl: typeof fetch = async (_url, init) => {
      expect(String(init?.body)).toContain('payment_intent=pi_test_123')
      const headers = new Headers(init?.headers)
      expect(headers.get('Idempotency-Key')).toBe('shop-refund-order1')
      return new Response(JSON.stringify({ id: 're_test_123' }), {
        status: 200,
      })
    }
    const refund = await refundStripePayment({
      secretKey: fakeStripeKey('test'),
      paymentIntentId: 'pi_test_123',
      idempotencyKey: 'shop-refund-order1',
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

  it('udelader mobilnummer når der ikke er cifre', async () => {
    const sender = shopSenderFromEnv({
      name: 'Naturklubben',
      address1: 'Skovvej 1',
      postalCode: '8000',
      city: 'Aarhus',
      email: 'shop@example.com',
    })
    let posted = ''
    const fetchImpl: typeof fetch = async (_url, init) => {
      posted = String(init?.body ?? '')
      return new Response(JSON.stringify({ id: 7, pkg_no: 'DAO7' }), {
        status: 200,
      })
    }
    await createShipmondoShipment({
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
        mobile: 'ingen',
      },
      pickupPointId: 'dao-1',
      weightG: 250,
      reference: 'ordre',
      testMode: true,
      fetchImpl,
    })
    expect(posted).not.toContain('"mobile"')
  })
})

async function paidOrder(
  t: Test,
  profileId: Awaited<ReturnType<typeof seedMember>>['profileId'],
) {
  const orderId = await t.mutation(internal.shop.insertPendingOrder, {
    profileId,
    productSlug: 'meshcore-node-2027',
    productName: 'Naturklubbens egen MeshCore-node',
    unitAmountOre: 49900,
    shippingAmountOre: 3900,
    shippingMethod: 'dao_pickup',
    pickupPointId: 'dao-1',
    pickupPointName: 'Brugsen',
    pickupPointAddress: 'Butiksvej 2',
    fullName: 'Test Medlem',
    email: 'medlem@example.com',
    phone: '12345678',
    address1: 'Skovvej 1',
    address2: 'stuen',
    postalCode: '8000',
    city: 'Aarhus',
    expectedDelivery: '2027',
  })
  const sessionId = `cs_test_paid_${orderId}`
  await t.mutation(internal.shop.attachStripeSession, {
    orderId,
    stripeSessionId: sessionId,
  })
  await t.mutation(internal.shop.markOrderPaid, {
    orderId,
    stripeSessionId: sessionId,
    stripePaymentIntentId: `pi_test_paid_${orderId}`,
    amountOre: 53800,
    currency: 'dkk',
  })
  return orderId
}

describe('shop claim, sletning og isolation', () => {
  it('afviser refundering når en forsendelse er claimet', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimShipment, {
      orderId,
      claim: 'pending:abc',
    })
    await expect(
      t.mutation(internal.shop.claimRefund, {
        orderId,
        claim: 'refund:1',
      }),
    ).rejects.toBeInstanceOf(ConvexError)
  })

  it('kræver preordered før persistShipment', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimShipment, {
      orderId,
      claim: 'pending:abc',
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, { status: 'refunded' })
    })
    await expect(
      t.mutation(internal.shop.persistShipment, {
        orderId,
        claim: 'pending:abc',
        shipmentId: '99',
        emailSent: false,
      }),
    ).rejects.toBeInstanceOf(ConvexError)
  })

  it('blokerer kontosletning ved åben forudbestilling og beholder pending med session', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    await seedMember(t, 'anden-admin@example.com', true)
    const orderId = await paidOrder(t, member.profileId)
    await expect(
      (await withAuthUser(t, member.userId)).mutation(
        api.account.requestDeletion,
        { confirmation: ACCOUNT_DELETION_CONFIRMATION },
      ),
    ).rejects.toBeInstanceOf(ConvexError)

    await t.mutation(internal.shop.markOrderRefunded, {
      orderId,
      stripeRefundId: 're_test_paid',
    })
    const pendingId = await t.mutation(internal.shop.insertPendingOrder, {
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
    })
    await t.mutation(internal.shop.attachStripeSession, {
      orderId: pendingId,
      stripeSessionId: 'cs_test_pending',
    })
    const exported = await (
      await withAuthUser(t, member.userId)
    ).query(api.account.exportData, {})
    const exportedPaid = exported.shopOrders.find(
      (row) => row.status === 'refunded',
    )
    expect(exportedPaid?.phone).toBe('12345678')
    expect(exportedPaid?.address2).toBe('stuen')
    expect(exportedPaid?.pickupPointName).toBe('Brugsen')
    expect(exportedPaid?.expectedDelivery).toBe('2027')
    expect(exportedPaid?.paidAt).toBeTypeOf('number')

    await expect(
      (await withAuthUser(t, member.userId)).mutation(
        api.account.requestDeletion,
        { confirmation: ACCOUNT_DELETION_CONFIRMATION },
      ),
    ).rejects.toBeInstanceOf(ConvexError)

    await t.mutation(internal.shop.cancelPendingOrder, {
      orderId: pendingId,
    })
    vi.useFakeTimers()
    try {
      await (
        await withAuthUser(t, member.userId)
      ).mutation(api.account.requestDeletion, {
        confirmation: ACCOUNT_DELETION_CONFIRMATION,
      })
      await t.finishAllScheduledFunctions(vi.runAllTimers)
    } finally {
      vi.useRealTimers()
    }
    const refunded = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(refunded?.pickupPointId).toBeUndefined()
    expect(refunded?.address1).toBe('')
  })

  it('viser kun egne ordrer', async () => {
    const t = setup()
    const a = await seedMember(t, 'a@example.com')
    const b = await seedMember(t, 'b@example.com')
    await paidOrder(t, a.profileId)
    const asB = await withAuthUser(t, b.userId)
    expect(await asB.query(api.shop.myOrders, {})).toEqual([])
  })
})

describe('stripe webhook', () => {
  async function signedWebhook(t: Test, body: string): Promise<Response> {
    const secret = fakeWebhookSecret()
    const timestamp = Math.floor(Date.now() / 1000)
    const sig = await hmacSha256Hex(secret, `${timestamp}.${body}`)
    return await t.fetch('/stripe/webhook', {
      method: 'POST',
      headers: { 'Stripe-Signature': `t=${timestamp},v1=${sig}` },
      body,
    })
  }

  it('tager imod betalte sessioner selv om nyt køb er slået fra', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    env.CONVEX_CLOUD_URL = 'https://preview.convex.cloud'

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
    })
    await t.mutation(internal.shop.attachStripeSession, {
      orderId,
      stripeSessionId: 'cs_test_hook',
    })
    const body = JSON.stringify({
      type: 'checkout.session.completed',
      livemode: false,
      data: {
        object: {
          id: 'cs_test_hook',
          payment_status: 'paid',
          currency: 'dkk',
          amount_total: 53800,
          payment_intent: 'pi_test_hook',
          metadata: {
            naturklubben_shop: 'true',
            order_id: orderId,
          },
        },
      },
    })
    const response = await signedWebhook(t, body)
    expect(response.status).toBe(200)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('preordered')
  })

  it('annullerer pending når checkout-sessionen udløber', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    env.CONVEX_CLOUD_URL = 'https://preview.convex.cloud'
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
    })
    await t.mutation(internal.shop.attachStripeSession, {
      orderId,
      stripeSessionId: 'cs_test_expired',
    })
    const response = await signedWebhook(
      t,
      JSON.stringify({
        type: 'checkout.session.expired',
        livemode: false,
        data: { object: { id: 'cs_test_expired' } },
      }),
    )
    expect(response.status).toBe(200)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('cancelled')
  })
})

describe('checkout shipment refund actions', () => {
  it('annullerer pending hvis Stripe-sessionen fejler', async () => {
    const env = testEnv()
    env.PAID_CHECKOUT_ENABLED = 'true'
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    env.CONVEX_CLOUD_URL = 'https://preview.convex.cloud'
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(JSON.stringify({ error: true }), { status: 500 }),
    )
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const asMember = await withAuthUser(t, member.userId)
    const asAdmin = await withAuthUser(
      t,
      (await seedMember(t, 'admin@example.com', true)).userId,
    )
    await asAdmin.mutation(api.shop.adminSetProductPrice, {
      productSlug: 'meshcore-node-2027',
      priceOre: 49900,
    })
    await asAdmin.mutation(api.shop.adminSetShippingPrice, {
      method: 'dao_pickup',
      priceOre: 3900,
    })
    await expect(
      asMember.action(api.shopCheckout.createCheckout, {
        productSlug: 'meshcore-node-2027',
        shippingMethod: 'dao_pickup',
        fullName: 'Test Medlem',
        email: 'medlem@example.com',
        address1: 'Skovvej 1',
        postalCode: '8000',
        city: 'Aarhus',
      }),
    ).rejects.toBeInstanceOf(ConvexError)
    const orders = await asMember.query(api.shop.myOrders, {})
    expect(orders[0]?.status).toBe('cancelled')
  })

  it('tvinger Shipmondo-testtilstand uden for produktion og springer købermail over', async () => {
    const env = testEnv()
    env.CONVEX_CLOUD_URL = 'https://preview.convex.cloud'
    env.SHIPMONDO_API_USER = 'user'
    env.SHIPMONDO_API_KEY = 'key'
    env.SHOP_SENDER_NAME = 'Naturklubben'
    env.SHOP_SENDER_ADDRESS1 = 'Skovvej 1'
    env.SHOP_SENDER_POSTAL_CODE = '8000'
    env.SHOP_SENDER_CITY = 'Aarhus'
    env.SHOP_SENDER_EMAIL = 'shop@example.com'
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      calls.push(String(url) + String(init?.body ?? ''))
      return new Response(JSON.stringify({ id: 42, pkg_no: 'DAO123' }), {
        status: 200,
      })
    })
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    const orderId = await paidOrder(t, member.profileId)
    const result = await (
      await withAuthUser(t, admin.userId)
    ).action(api.shopCheckout.adminCreateShipment, { orderId })
    expect(result.testMode).toBe(true)
    expect(result.emailSent).toBe(false)
    expect(calls.some((call) => call.includes('"test_mode":true'))).toBe(true)
    expect(calls.some((call) => call.includes('api.resend.com'))).toBe(false)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('shipped')
  })

  it('afviser almindelige medlemmer på admin-handlinger', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    const asMember = await withAuthUser(t, member.userId)
    await expect(
      asMember.action(api.shopCheckout.adminCreateShipment, { orderId }),
    ).rejects.toBeInstanceOf(ConvexError)
    await expect(
      asMember.action(api.shopCheckout.adminRefund, { orderId }),
    ).rejects.toBeInstanceOf(ConvexError)
  })

  it('refunderer en forudbestilling via adminRefund', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    vi.stubGlobal('fetch', async (url: string | URL, init?: RequestInit) => {
      expect(String(url)).toContain('/refunds')
      expect(new Headers(init?.headers).get('Idempotency-Key')).toMatch(
        /^shop-refund-/,
      )
      return new Response(JSON.stringify({ id: 're_test_admin' }), {
        status: 200,
      })
    })
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    const orderId = await paidOrder(t, member.profileId)
    const result = await (
      await withAuthUser(t, admin.userId)
    ).action(api.shopCheckout.adminRefund, { orderId })
    expect(result.refundId).toBe('re_test_admin')
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('refunded')
    expect(order?.stripeRefundId).toBe('re_test_admin')
  })
})

describe('webhook rejection and refunds', () => {
  async function signedWebhook(t: Test, body: string): Promise<Response> {
    const secret = fakeWebhookSecret()
    const timestamp = Math.floor(Date.now() / 1000)
    const sig = await hmacSha256Hex(secret, `${timestamp}.${body}`)
    return await t.fetch('/stripe/webhook', {
      method: 'POST',
      headers: { 'Stripe-Signature': `t=${timestamp},v1=${sig}` },
      body,
    })
  }

  it('afviser ugyldig signatur og live-hændelser på testnøgle', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    const t = setup()
    const bad = await t.fetch('/stripe/webhook', {
      method: 'POST',
      headers: { 'Stripe-Signature': 't=1,v1=' + '0'.repeat(64) },
      body: '{}',
    })
    expect(bad.status).toBe(400)
    const live = await signedWebhook(
      t,
      JSON.stringify({
        type: 'checkout.session.completed',
        livemode: true,
        data: { object: { id: 'cs_live' } },
      }),
    )
    expect(live.status).toBe(400)
  })

  it('markerer kun fuld refundering og gemmer re_-id', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    const partial = await signedWebhook(
      t,
      JSON.stringify({
        type: 'charge.refunded',
        livemode: false,
        data: {
          object: {
            id: 'ch_test_partial',
            refunded: false,
            payment_intent: `pi_test_paid_${orderId}`,
            refunds: { data: [{ id: 're_partial' }] },
          },
        },
      }),
    )
    expect(partial.status).toBe(200)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(orderId)))?.status,
    ).toBe('preordered')

    const full = await signedWebhook(
      t,
      JSON.stringify({
        type: 'charge.refunded',
        livemode: false,
        data: {
          object: {
            id: 'ch_test_full',
            refunded: true,
            payment_intent: `pi_test_paid_${orderId}`,
            refunds: { data: [{ id: 're_full' }] },
          },
        },
      }),
    )
    expect(full.status).toBe(200)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('refunded')
    expect(order?.stripeRefundId).toBe('re_full')
  })
})

describe('tredje review', () => {
  it('anonymiserer ikke en betalt ordre mens sletningen kun er reserveret', async () => {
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
    })
    await expect(
      (await withAuthUser(t, member.userId)).mutation(
        api.account.requestDeletion,
        { confirmation: ACCOUNT_DELETION_CONFIRMATION },
      ),
    ).rejects.toBeInstanceOf(ConvexError)

    await t.run(async (ctx) => {
      await ctx.db.patch(member.profileId, { deletionReservedAt: Date.now() })
    })
    await expect(
      t.mutation(internal.shop.attachStripeSession, {
        orderId,
        stripeSessionId: 'cs_race',
      }),
    ).rejects.toBeInstanceOf(ConvexError)
    const pending = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(pending?.address1).toBe('Skovvej 1')
    expect(pending?.fullName).toBe('Test Medlem')
    expect(pending?.stripeSessionId).toBeUndefined()

    const result = await t.mutation(internal.account.completeDeletion, {
      profileId: member.profileId,
    })
    expect(result).toMatchObject({ deleted: false, reason: 'shop_open' })
    const profile = await t.run(
      async (ctx) => await ctx.db.get(member.profileId),
    )
    expect(profile?.deletionReservedAt).toBeUndefined()
    const kept = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(kept?.address1).toBe('Skovvej 1')
  })

  it('overtager ikke en gammel forsendelseslås automatisk', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimShipment, {
      orderId,
      claim: `pending:${Date.now() - 11 * 60 * 1000}:old`,
    })
    await expect(
      t.mutation(internal.shop.claimShipment, {
        orderId,
        claim: `pending:${Date.now()}:new`,
      }),
    ).rejects.toBeInstanceOf(ConvexError)
  })

  it('rydder en lås kun når opslaget lykkes', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    env.SHIPMONDO_API_USER = 'user'
    env.SHIPMONDO_API_KEY = 'key'
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    const asAdmin = await withAuthUser(t, admin.userId)

    const refundOrder = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimRefund, {
      orderId: refundOrder,
      claim: `refund:${Date.now() - 11 * 60 * 1000}:old`,
    })
    vi.stubGlobal('fetch', async () => {
      throw new Error('network')
    })
    await expect(
      asAdmin.action(api.shopCheckout.adminRecoverStaleClaim, {
        orderId: refundOrder,
      }),
    ).rejects.toBeInstanceOf(ConvexError)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(refundOrder)))
        ?.stripeRefundClaim,
    ).toBeTruthy()

    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 're_found', status: 'succeeded', amount: 53800 }],
          }),
          { status: 200 },
        ),
    )
    const refunded = await asAdmin.action(
      api.shopCheckout.adminRecoverStaleClaim,
      { orderId: refundOrder },
    )
    expect(refunded.outcome).toBe('refunded')

    const shipOrder = await paidOrder(t, member.profileId)
    await t.run(async (ctx) => {
      await ctx.db.patch(shipOrder, {
        stripeSessionId: 'cs_ship',
        stripePaymentIntentId: 'pi_ship',
      })
    })
    await t.mutation(internal.shop.claimShipment, {
      orderId: shipOrder,
      claim: `pending:${Date.now() - 11 * 60 * 1000}:ship`,
    })
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify([{ id: 77, pkg_no: 'DAO77', reference: shipOrder }]),
          { status: 200 },
        ),
    )
    const shipped = await asAdmin.action(
      api.shopCheckout.adminRecoverStaleClaim,
      { orderId: shipOrder },
    )
    expect(shipped.outcome).toBe('shipped')

    const releaseOrder = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimShipment, {
      orderId: releaseOrder,
      claim: `pending:${Date.now() - 11 * 60 * 1000}:rel`,
    })
    vi.stubGlobal(
      'fetch',
      async () => new Response(JSON.stringify([]), { status: 200 }),
    )
    const released = await asAdmin.action(
      api.shopCheckout.adminRecoverStaleClaim,
      { orderId: releaseOrder },
    )
    expect(released.outcome).toBe('released')
  })

  it('sender ikke bekræftelsen to gange og gentager kun midlertidige mailfejl', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    const firstClaim = `mail:${Date.now()}:a`
    const first = await t.mutation(internal.shop.claimConfirmationEmail, {
      orderId,
      claim: firstClaim,
    })
    expect(first.send).toBe(true)
    const second = await t.mutation(internal.shop.claimConfirmationEmail, {
      orderId,
      claim: `mail:${Date.now()}:b`,
    })
    expect(second.send).toBe(false)

    const env = testEnv()
    env.RESEND_API_KEY = 're_test'
    let calls = 0
    vi.stubGlobal('fetch', async () => {
      calls += 1
      return new Response(JSON.stringify({ message: 'bad' }), { status: 422 })
    })
    await t.mutation(internal.shop.releaseConfirmationEmailClaim, {
      orderId,
      claim: firstClaim,
    })
    const result = await t.action(
      internal.shopCheckout.sendPreorderConfirmation,
      {
        orderId,
      },
    )
    expect(result.sent).toBe(false)
    expect(calls).toBe(1)
  })
})

describe('fjerde review', () => {
  it('bruger charge.refunds-opslaget når webhooken mangler refund-listen', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            data: [
              { id: 're_part_a', status: 'succeeded', amount: 20000 },
              { id: 're_part_b', status: 'succeeded', amount: 33800 },
            ],
          }),
          { status: 200 },
        ),
    )
    const secret = fakeWebhookSecret()
    const body = JSON.stringify({
      type: 'charge.refunded',
      livemode: false,
      data: {
        object: {
          id: 'ch_test_parts',
          refunded: true,
          payment_intent: `pi_test_paid_${orderId}`,
        },
      },
    })
    const timestamp = Math.floor(Date.now() / 1000)
    const sig = await hmacSha256Hex(secret, `${timestamp}.${body}`)
    const response = await t.fetch('/stripe/webhook', {
      method: 'POST',
      headers: { 'Stripe-Signature': `t=${timestamp},v1=${sig}` },
      body,
    })
    expect(response.status).toBe(200)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('refunded')
    expect(order?.stripeRefundId).toBe('re_part_b')
  })

  it('afviser recovery for ikke-admin og for en frisk lås', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    const orderId = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimRefund, {
      orderId,
      claim: `refund:${Date.now()}:fresh`,
    })
    await expect(
      (await withAuthUser(t, member.userId)).action(
        api.shopCheckout.adminRecoverStaleClaim,
        { orderId },
      ),
    ).rejects.toBeInstanceOf(ConvexError)
    await expect(
      (await withAuthUser(t, admin.userId)).action(
        api.shopCheckout.adminRecoverStaleClaim,
        { orderId },
      ),
    ).rejects.toBeInstanceOf(ConvexError)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(orderId)))
        ?.stripeRefundClaim,
    ).toBeTruthy()
  })

  it('beholder refund-låsen mens Stripe har en pending refund', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const admin = await seedMember(t, 'admin@example.com', true)
    const orderId = await paidOrder(t, member.profileId)
    await t.mutation(internal.shop.claimRefund, {
      orderId,
      claim: `refund:${Date.now() - 11 * 60 * 1000}:old`,
    })
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 're_wait', status: 'pending', amount: 53800 }],
          }),
          { status: 200 },
        ),
    )
    await expect(
      (await withAuthUser(t, admin.userId)).action(
        api.shopCheckout.adminRecoverStaleClaim,
        { orderId },
      ),
    ).rejects.toBeInstanceOf(ConvexError)
    const order = await t.run(async (ctx) => await ctx.db.get(orderId))
    expect(order?.status).toBe('preordered')
    expect(order?.stripeRefundClaim).toBeTruthy()
  })

  it('annullerer gamle pending-ordrer og lader en sessionløs ordre slippe sletningen', async () => {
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
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, {
        createdAt: Date.now() - 16 * 60 * 1000,
      })
    })
    const cleaned = await t.action(
      internal.shopCheckout.cancelStalePendingOrders,
      {},
    )
    expect(cleaned.cancelled).toBe(1)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(orderId)))?.status,
    ).toBe('cancelled')

    const leftover = await t.mutation(internal.shop.insertPendingOrder, {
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
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(leftover, {
        createdAt: Date.now() - 16 * 60 * 1000,
      })
    })
    vi.useFakeTimers()
    try {
      await (
        await withAuthUser(t, member.userId)
      ).mutation(api.account.requestDeletion, {
        confirmation: ACCOUNT_DELETION_CONFIRMATION,
      })
      await t.finishAllScheduledFunctions(vi.runAllTimers)
    } finally {
      vi.useRealTimers()
    }
    expect(
      await t.run(async (ctx) => await ctx.db.get(member.profileId)),
    ).toBeNull()
  })

  it('kaster når Shipmondo matcher referencen men mangler et gyldigt id', async () => {
    await expect(
      findShipmondoShipmentByReference({
        apiUser: 'user',
        apiKey: 'key',
        reference: 'order-1',
        fetchImpl: async () =>
          new Response(
            JSON.stringify([{ reference: 'order-1', pkg_no: 'DAO1' }]),
            { status: 200 },
          ),
      }),
    ).rejects.toThrow('SHIPMONDO_LOOKUP_FAILED')
  })
})

describe('opfølgning før betaling', () => {
  async function pendingWithSession(
    t: Test,
    profileId: Awaited<ReturnType<typeof seedMember>>['profileId'],
    sessionId: string,
    createdAt: number,
  ) {
    const orderId = await t.mutation(internal.shop.insertPendingOrder, {
      profileId,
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
    })
    await t.mutation(internal.shop.attachStripeSession, {
      orderId,
      stripeSessionId: sessionId,
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(orderId, { createdAt })
    })
    return orderId
  }

  it('annullerer kun en gammel session når Stripe siger udløbet eller ubetalt', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const old = Date.now() - 26 * 60 * 60 * 1000
    const expiredId = await pendingWithSession(
      t,
      member.profileId,
      'cs_exp',
      old,
    )
    const paidId = await pendingWithSession(t, member.profileId, 'cs_paid', old)
    const errorId = await pendingWithSession(t, member.profileId, 'cs_err', old)

    vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes('cs_exp')) {
        return new Response(
          JSON.stringify({ status: 'expired', payment_status: 'unpaid' }),
          { status: 200 },
        )
      }
      if (url.includes('cs_paid')) {
        return new Response(
          JSON.stringify({ status: 'complete', payment_status: 'paid' }),
          { status: 200 },
        )
      }
      throw new Error('network')
    })

    const cleaned = await t.action(
      internal.shopCheckout.cancelStalePendingOrders,
      {},
    )
    expect(cleaned.cancelled).toBe(1)
    expect(cleaned.skipped).toBe(2)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(expiredId)))?.status,
    ).toBe('cancelled')
    expect((await t.run(async (ctx) => await ctx.db.get(paidId)))?.status).toBe(
      'pending',
    )
    expect(
      (await t.run(async (ctx) => await ctx.db.get(errorId)))?.status,
    ).toBe('pending')
  })

  it('genopliver en annulleret ordre når den samme Stripe-session er betalt', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await pendingWithSession(
      t,
      member.profileId,
      'cs_revive',
      Date.now(),
    )
    await t.mutation(internal.shop.cancelPendingOrder, { orderId })
    const paid = await t.mutation(internal.shop.markOrderPaid, {
      orderId,
      stripeSessionId: 'cs_revive',
      stripePaymentIntentId: 'pi_revive',
      amountOre: 53800,
      currency: 'dkk',
    })
    expect(paid.duplicate).toBe(false)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(orderId)))?.status,
    ).toBe('preordered')
  })

  it('svarer 500 når den fulde refundering stadig er pending', async () => {
    const env = testEnv()
    env.STRIPE_SECRET_KEY = fakeStripeKey('test')
    env.STRIPE_WEBHOOK_SECRET = fakeWebhookSecret()
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const orderId = await paidOrder(t, member.profileId)
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 're_wait', status: 'pending', amount: 53800 }],
          }),
          { status: 200 },
        ),
    )
    const secret = fakeWebhookSecret()
    const body = JSON.stringify({
      type: 'charge.refunded',
      livemode: false,
      data: {
        object: {
          id: 'ch_pending_refund',
          refunded: true,
          payment_intent: `pi_test_paid_${orderId}`,
        },
      },
    })
    const timestamp = Math.floor(Date.now() / 1000)
    const sig = await hmacSha256Hex(secret, `${timestamp}.${body}`)
    const response = await t.fetch('/stripe/webhook', {
      method: 'POST',
      headers: { 'Stripe-Signature': `t=${timestamp},v1=${sig}` },
      body,
    })
    expect(response.status).toBe(500)
    expect(
      (await t.run(async (ctx) => await ctx.db.get(orderId)))?.status,
    ).toBe('preordered')
  })

  it('rydder højst 100 pending-ordrer pr. kørsel', async () => {
    const t = setup()
    const member = await seedMember(t, 'medlem@example.com')
    const staleAt = Date.now() - 16 * 60 * 1000
    await t.run(async (ctx) => {
      for (let i = 0; i < 101; i += 1) {
        await ctx.db.insert('shopOrders', {
          profileId: member.profileId,
          productSlug: 'meshcore-node-2027',
          productName: 'Naturklubbens egen MeshCore-node',
          quantity: 1,
          unitAmountOre: 49900,
          shippingAmountOre: 3900,
          amountOre: 53800,
          currency: 'dkk',
          status: 'pending',
          shippingMethod: 'dao_pickup',
          fullName: 'Test Medlem',
          email: 'medlem@example.com',
          address1: 'Skovvej 1',
          postalCode: '8000',
          city: 'Aarhus',
          createdAt: staleAt,
        })
      }
    })
    const cleaned = await t.action(
      internal.shopCheckout.cancelStalePendingOrders,
      {},
    )
    expect(cleaned.cancelled).toBe(100)
    const leftover = await t.run(async (ctx) => {
      const rows = await ctx.db
        .query('shopOrders')
        .withIndex('by_status', (q) => q.eq('status', 'pending'))
        .collect()
      return rows.length
    })
    expect(leftover).toBe(1)
  })
})
