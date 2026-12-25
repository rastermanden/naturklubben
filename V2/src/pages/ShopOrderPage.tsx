import { Link, useSearchParams } from 'react-router-dom'
import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { formatOre, orderStatusLabel } from '../features/shop/shopCopy'

export default function ShopOrderPage() {
  const [params] = useSearchParams()
  const status = params.get('status')
  const orders = useQuery(api.shop.myOrders, {})
  const latest = orders?.[0]

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold text-ink-body">Din ordre</h1>
      {status === 'annulleret' && (
        <p className="text-ink-body">
          Betalingen blev ikke gennemført. Du kan gå tilbage til shoppen og
          prøve igen.
        </p>
      )}
      {status === 'ok' && (
        <p className="text-ink-body">
          Tak. Hvis betalingen er gået igennem, står ordren som forudbestilt. Du
          får en mail, der siger, at det er en forudbestilling.
        </p>
      )}
      {latest && (
        <section className="rounded-xl border border-line-soft bg-surface p-4">
          <p className="font-medium text-ink-body">{latest.productName}</p>
          <p className="text-ink-muted">{orderStatusLabel(latest.status)}</p>
          <p className="text-ink-muted">{formatOre(latest.amountOre)}</p>
          {latest.expectedDelivery && (
            <p className="text-ink-muted">
              Forventet levering: {latest.expectedDelivery}
            </p>
          )}
        </section>
      )}
      <Link to="/shop" className="text-ink-muted underline">
        Tilbage til shoppen
      </Link>
    </main>
  )
}
