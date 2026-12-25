import { useState } from 'react'
import { useAction, useMutation, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { AdminSection } from '../members/AdminSection'
import { formatOre, orderStatusLabel } from '../shop/shopCopy'

function kronerToOre(value: string): number | null {
  const trimmed = value.trim().replace(',', '.')
  if (!trimmed) return null
  const kroner = Number(trimmed)
  if (!Number.isFinite(kroner)) return null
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
  const [message, setMessage] = useState<string | null>(null)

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
              void setProductPrice({
                productSlug: product.slug,
                priceOre: price,
              })
              if (delivery.trim()) {
                void setDelivery({
                  productSlug: product.slug,
                  expectedDelivery: delivery,
                })
              }
              setMessage('Pris og levering er gemt.')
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
              className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white"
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
              void setShippingPrice({
                method: method.id,
                priceOre: kronerToOre(String(form.get('price') ?? '')),
              })
              setMessage('Fragtpris er gemt.')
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
              className="min-h-11 rounded-lg border border-line-strong px-3"
            >
              Gem fragt
            </button>
          </form>
        ))}
        {message && <p className="text-sm text-ink-muted">{message}</p>}
      </AdminSection>

      <AdminSection
        title="Forsendelse"
        description="MeshCore-noden har et lithiumbatteri i udstyret, UN3481. DAO, GLS og PostNord skal bekræfte, at de tager den, før første rigtige forsendelse. Shipmondo testtilstand laver ingen label-PDF."
      >
        <p className="text-sm text-ink-muted">
          DAO pakkeshop bruger koden DAO_STS og kræver køberens e-mail, så
          pakkeshoppen kan sende besked. GLS pakkeshop er GLSDK_SD. PostNord
          hjemmelevering er PDK_MH. DAO pakkeshop er standard.
        </p>
      </AdminSection>

      <AdminSection title="Ordrer" count={orders?.length}>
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
                  className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white"
                  onClick={() =>
                    void createShipment({
                      orderId: order.id as Id<'shopOrders'>,
                    }).then(() => setMessage('Forsendelsen er oprettet.'))
                  }
                >
                  Markér som sendt
                </button>
                <button
                  type="button"
                  className="min-h-11 rounded-lg border border-danger-line px-4 py-2 text-danger-strong"
                  onClick={() =>
                    void refund({
                      orderId: order.id as Id<'shopOrders'>,
                    }).then(() => setMessage('Beløbet er refunderet.'))
                  }
                >
                  Refundér
                </button>
              </div>
            )}
          </div>
        ))}
      </AdminSection>
    </>
  )
}
