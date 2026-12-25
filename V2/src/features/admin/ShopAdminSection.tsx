import { useEffect, useState } from 'react'
import { useAction, useMutation, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { AdminSection } from '../members/AdminSection'
import { errorCode } from '../auth/authErrors'
import { formatOre, orderStatusLabel } from '../shop/shopCopy'

const ADMIN_ERRORS: Record<string, string> = {
  SHOP_PRICE_INVALID: 'Skriv en gyldig pris.',
  SHOP_DELIVERY_INVALID: 'Skriv en forventet levering.',
  SHOP_ORDER_NOT_PREORDERED: 'Ordren kan ikke ændres nu.',
  SHOP_SHIPMENT_STARTED: 'Forsendelsen er allerede startet.',
  SHOP_SHIPMENT_PENDING: 'Forsendelsen er allerede i gang.',
  SHOP_REFUND_PENDING: 'Refunderingen er allerede i gang.',
  SHOP_PAYMENT_MISSING: 'Betalingen mangler på ordren.',
  SHIPMONDO_NOT_CONFIGURED: 'Shipmondo er ikke sat op.',
  SHOP_SENDER_MISSING: 'Afsenderadressen mangler.',
  SHOP_RECEIVER_EMAIL_REQUIRED: 'Køberens e-mail mangler.',
  SHOP_CHECKOUT_DISABLED: 'Betaling er ikke sat op.',
  SHOP_RECOVERY_REFUSED:
    'Låsen blev ikke ryddet, fordi Stripe eller Shipmondo ikke kunne tjekkes.',
  SHOP_RECOVERY_NOTHING: 'Der var ingen lås at rydde.',
  SHOP_CLAIM_FRESH: 'Låsen er for ny til at blive ryddet.',
  STRIPE_REFUND_FAILED: 'Refunderingen fejlede.',
  SHIPMONDO_SHIPMENT_FAILED: 'Forsendelsen kunne ikke oprettes.',
}

function adminError(error: unknown): string {
  const code = errorCode(error)
  if (code && ADMIN_ERRORS[code]) return ADMIN_ERRORS[code]
  return 'Noget gik galt. Prøv igen.'
}

function claimIsOld(claim: string | null | undefined): boolean {
  if (!claim) return false
  const stamp = Number(claim.split(':')[1])
  if (!Number.isFinite(stamp)) return true
  return Date.now() - stamp > 10 * 60 * 1000
}

function kronerToOre(value: string): number | null | 'invalid' {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) return null
  const kroner = Number(trimmed)
  if (!Number.isFinite(kroner) || kroner < 0) return 'invalid'
  return Math.round(kroner * 100)
}

export function ShopAdminSection() {
  const catalog = useQuery(api.shop.adminCatalog, {})
  const orders = useQuery(api.shop.adminOrders, {})
  const setProductPrice = useMutation(api.shop.adminSetProductPrice)
  const setDelivery = useMutation(api.shop.adminSetExpectedDelivery)
  const setShippingPrice = useMutation(api.shop.adminSetShippingPrice)
  const createShipment = useAction(api.shopCheckout.adminCreateShipment)
  const refund = useAction(api.shopCheckout.adminRefund)
  const recover = useAction(api.shopCheckout.adminRecoverStaleClaim)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [orderMessage, setOrderMessage] = useState<string | null>(null)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(
      () => setTick((value) => value + 1),
      30_000,
    )
    return () => window.clearInterval(timer)
  }, [])

  return (
    <>
      <AdminSection
        title="Shoppriser"
        description="Uden pris kan medlemmer kun sige, at de er interesseret. Priser er inkl. 25 % moms. Forventet levering vises ved forudbestillingen."
      >
        {(catalog?.products ?? []).map((product) => (
          <form
            key={product.slug}
            className="flex flex-col gap-2 rounded-lg border border-line p-3"
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              const price = kronerToOre(String(form.get('price') ?? ''))
              const delivery = String(form.get('delivery') ?? '')
              if (price === 'invalid') {
                setError('Skriv en gyldig pris.')
                setMessage(null)
                return
              }
              setBusyId(product.slug)
              setError(null)
              void (async () => {
                try {
                  await setProductPrice({
                    productSlug: product.slug,
                    priceOre: price,
                  })
                  if (delivery.trim()) {
                    await setDelivery({
                      productSlug: product.slug,
                      expectedDelivery: delivery,
                    })
                  }
                  setMessage('Pris og levering er gemt.')
                } catch (caught) {
                  setMessage(null)
                  setError(adminError(caught))
                } finally {
                  setBusyId(null)
                }
              })()
            }}
          >
            <p className="font-medium text-ink-body">{product.name}</p>
            <label className="text-sm text-ink-muted">
              Pris i kroner
              <input
                name="price"
                defaultValue={
                  product.priceOre === null
                    ? ''
                    : String(product.priceOre / 100)
                }
                className="mt-1 min-h-11 w-full rounded-lg border border-line px-3"
              />
            </label>
            <label className="text-sm text-ink-muted">
              Forventet levering
              <input
                name="delivery"
                defaultValue={product.expectedDelivery ?? ''}
                className="mt-1 min-h-11 w-full rounded-lg border border-line px-3"
              />
            </label>
            <button
              type="submit"
              disabled={busyId === product.slug}
              className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white disabled:opacity-50"
            >
              Gem
            </button>
          </form>
        ))}
        {(catalog?.shipping ?? []).map((method) => (
          <form
            key={method.id}
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              const form = new FormData(event.currentTarget)
              const price = kronerToOre(String(form.get('price') ?? ''))
              if (price === 'invalid') {
                setError('Skriv en gyldig fragtpris.')
                setMessage(null)
                return
              }
              setBusyId(method.id)
              setError(null)
              void (async () => {
                try {
                  await setShippingPrice({
                    method: method.id,
                    priceOre: price,
                  })
                  setMessage('Fragtpris er gemt.')
                } catch (caught) {
                  setMessage(null)
                  setError(adminError(caught))
                } finally {
                  setBusyId(null)
                }
              })()
            }}
          >
            <label className="text-sm text-ink-muted">
              {method.label}
              <input
                name="price"
                defaultValue={
                  method.priceOre === null ? '' : String(method.priceOre / 100)
                }
                className="mt-1 min-h-11 rounded-lg border border-line px-3"
              />
            </label>
            <button
              type="submit"
              disabled={busyId === method.id}
              className="min-h-11 rounded-lg border border-line-strong px-3 disabled:opacity-50"
            >
              Gem fragt
            </button>
          </form>
        ))}
        {message && <p className="text-sm text-ink-muted">{message}</p>}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </AdminSection>

      <AdminSection
        title="Forsendelse"
        description="MeshCore-noden har et lithiumbatteri i udstyret, UN3481. DAO, GLS og PostNord skal bekræfte, at de tager den, før første rigtige forsendelse. På preview og udvikling oprettes forsendelser i Shipmondo testtilstand, og køberen får ingen mail."
      >
        <p className="text-sm text-ink-muted">
          DAO pakkeshop bruger koden DAO_STS og kræver køberens e-mail, så
          pakkeshoppen kan sende besked. GLS pakkeshop er GLSDK_SD. PostNord
          hjemmelevering er PDK_MH. DAO pakkeshop er standard.
        </p>
      </AdminSection>

      <AdminSection title="Ordrer" count={orders?.length}>
        {orderMessage && (
          <p className="text-sm text-ink-muted">{orderMessage}</p>
        )}
        {orderError && (
          <p role="alert" className="text-sm text-danger">
            {orderError}
          </p>
        )}
        {(orders ?? []).map((order) => (
          <div
            key={order.id}
            className="flex flex-col gap-2 rounded-lg border border-line p-3"
          >
            <p className="font-medium text-ink-body">
              {order.productName}. {orderStatusLabel(order.status)}
            </p>
            <p className="text-sm text-ink-muted">
              {order.fullName}, {order.email}
            </p>
            <p className="text-sm text-ink-muted">
              {order.address1}, {order.postalCode} {order.city}
            </p>
            <p className="text-sm text-ink-muted">
              {formatOre(order.amountOre)}
              {order.expectedDelivery
                ? `. Levering: ${order.expectedDelivery}`
                : ''}
            </p>
            {order.status === 'preordered' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === order.id}
                  className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white disabled:opacity-50"
                  onClick={() => {
                    if (
                      !window.confirm(
                        'Opret forsendelsen og markér ordren som sendt?',
                      )
                    ) {
                      return
                    }
                    setBusyId(order.id)
                    setOrderError(null)
                    void createShipment({
                      orderId: order.id as Id<'shopOrders'>,
                    })
                      .then(() => setOrderMessage('Forsendelsen er oprettet.'))
                      .catch((caught: unknown) => {
                        setOrderMessage(null)
                        setOrderError(adminError(caught))
                      })
                      .finally(() => setBusyId(null))
                  }}
                >
                  Markér som sendt
                </button>
                <button
                  type="button"
                  disabled={busyId === order.id}
                  className="min-h-11 rounded-lg border border-danger-line px-4 py-2 text-danger-strong disabled:opacity-50"
                  onClick={() => {
                    if (!window.confirm('Refundér hele beløbet via Stripe?')) {
                      return
                    }
                    setBusyId(order.id)
                    setOrderError(null)
                    void refund({
                      orderId: order.id as Id<'shopOrders'>,
                    })
                      .then(() => setOrderMessage('Beløbet er refunderet.'))
                      .catch((caught: unknown) => {
                        setOrderMessage(null)
                        setOrderError(adminError(caught))
                      })
                      .finally(() => setBusyId(null))
                  }}
                >
                  Refundér
                </button>
                {claimIsOld(order.shipmentId) ||
                claimIsOld(order.refundClaim) ? (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    className="min-h-11 rounded-lg border border-line-strong px-4 py-2 disabled:opacity-50"
                    onClick={() => {
                      if (
                        !window.confirm(
                          'Tjek Stripe eller Shipmondo, før låsen ryddes?',
                        )
                      ) {
                        return
                      }
                      setBusyId(order.id)
                      setOrderError(null)
                      void recover({
                        orderId: order.id as Id<'shopOrders'>,
                      })
                        .then((result) =>
                          setOrderMessage(
                            result.outcome === 'refunded'
                              ? 'Stripe havde allerede refunderet ordren.'
                              : result.outcome === 'shipped'
                                ? 'Shipmondo havde allerede oprettet forsendelsen.'
                                : 'Låsen er ryddet. Der var ingen forsendelse eller refundering.',
                          ),
                        )
                        .catch((caught: unknown) => {
                          setOrderMessage(null)
                          setOrderError(adminError(caught))
                        })
                        .finally(() => setBusyId(null))
                    }}
                  >
                    Ryd gammel lås
                  </button>
                ) : null}
              </div>
            )}
          </div>
        ))}
      </AdminSection>
    </>
  )
}
