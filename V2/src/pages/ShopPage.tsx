import { useMemo, useState, type FormEvent } from 'react'
import { useAction, useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { errorCode } from '../features/auth/authErrors'
import {
  SHOP_SOURCES,
  formatOre,
  orderStatusLabel,
} from '../features/shop/shopCopy'

type ShippingId = 'dao_pickup' | 'gls_pickup' | 'postnord_home'

const SHOP_ERRORS: Record<string, string> = {
  SHOP_PRICE_MISSING: 'Prisen er ikke sat endnu.',
  SHOP_SHIPPING_PRICE_MISSING: 'Fragtprisen er ikke sat endnu.',
  SHOP_CHECKOUT_DISABLED: 'Betaling er ikke åben endnu.',
  SHOP_ZIP_INVALID: 'Skriv et dansk postnummer på fire cifre.',
  SHOP_ADDRESS_INVALID: 'Skriv adresse og by.',
  SHOP_NAME_INVALID: 'Skriv dit navn.',
  SHOP_EMAIL_INVALID: 'Skriv en gyldig e-mailadresse.',
  SHOP_PICKUP_INVALID: 'Vælg en pakkeshop.',
  NOT_A_MEMBER: 'Du skal være logget ind som medlem.',
  STRIPE_SESSION_FAILED: 'Betalingen kunne ikke startes. Prøv igen.',
  SHOP_PRODUCT_UNKNOWN: 'Produktet findes ikke.',
  SHIPMONDO_PICKUP_FAILED: 'Pakkeshopsøgningen fejlede. Prøv igen.',
}

function shopError(error: unknown): string {
  const code = errorCode(error)
  if (code && SHOP_ERRORS[code]) return SHOP_ERRORS[code]
  return 'Noget gik galt. Prøv igen.'
}

const MESHCORE_IMAGES = [
  {
    src: 'shop/meshcore/meshcore-kabinet.webp',
    alt: 'MeshCore-enhed i 3D-printet kabinet',
    width: 1200,
    height: 866,
  },
  {
    src: 'shop/meshcore/meshcore-print-top.webp',
    alt: 'Printplade set fra oversiden',
    width: 1200,
    height: 900,
  },
  {
    src: 'shop/meshcore/meshcore-print-bund.webp',
    alt: 'Printplade set fra undersiden',
    width: 1200,
    height: 900,
  },
] as const

/** Billeder af MeshCore-prototypen. Kun MeshCore-produktet har billeder. */
function MeshCoreGallery() {
  const [main, ...rest] = MESHCORE_IMAGES
  const base = import.meta.env.BASE_URL
  return (
    <figure
      className="flex flex-col gap-2"
      aria-label="Billeder af MeshCore-prototypen"
    >
      <img
        src={`${base}${main.src}`}
        alt={main.alt}
        width={main.width}
        height={main.height}
        decoding="async"
        className="aspect-[1200/866] h-auto w-full rounded-lg border border-line-soft object-cover"
      />
      <div className="grid grid-cols-2 gap-2">
        {rest.map((image) => (
          <img
            key={image.src}
            src={`${base}${image.src}`}
            alt={image.alt}
            width={image.width}
            height={image.height}
            loading="lazy"
            decoding="async"
            className="aspect-[4/3] h-auto w-full rounded-lg border border-line-soft object-cover"
          />
        ))}
      </div>
      <figcaption className="text-sm text-ink-muted">
        Visualisering af prototype. Billederne er renders af kabinettet og
        printpladen.
      </figcaption>
    </figure>
  )
}

export default function ShopPage() {
  const catalog = useQuery(api.shop.catalog, {})
  const checkout = useQuery(api.shopCheckout.checkoutStatus, {})
  const orders = useQuery(api.shop.myOrders, {})
  const setInterest = useMutation(api.shop.setInterest)
  const createCheckout = useAction(api.shopCheckout.createCheckout)
  const pickupPoints = useAction(api.shopCheckout.pickupPoints)

  const product = catalog?.products[0]
  const shipping = catalog?.shipping ?? []
  const defaultMethod =
    shipping.find((method) => method.isDefault)?.id ?? 'dao_pickup'

  const [shippingMethod, setShippingMethod] = useState<ShippingId>(
    defaultMethod as ShippingId,
  )
  const [zipcode, setZipcode] = useState('')
  const [points, setPoints] = useState<
    Array<{
      id: string
      name: string
      address: string
      zipcode: string
      city: string
    }>
  >([])
  const [pickupMessage, setPickupMessage] = useState<string | null>(null)
  const [pickupPointId, setPickupPointId] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [address1, setAddress1] = useState('')
  const [address2, setAddress2] = useState('')
  const [postalCode, setPostalCode] = useState('')
  const [city, setCity] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedShipping = shipping.find(
    (method) => method.id === shippingMethod,
  )
  const canBuy = Boolean(
    product?.priceOre &&
    selectedShipping?.priceOre !== null &&
    selectedShipping?.priceOre !== undefined &&
    checkout?.checkoutEnabled,
  )

  const selectedPoint = useMemo(
    () => points.find((point) => point.id === pickupPointId) ?? null,
    [points, pickupPointId],
  )

  async function searchPickup() {
    setError(null)
    const carrier = shippingMethod === 'gls_pickup' ? 'gls' : 'dao'
    try {
      const result = await pickupPoints({ carrier, zipcode })
      setPoints(result.points)
      setPickupMessage(result.message)
    } catch (caught) {
      setError(shopError(caught))
    }
  }

  async function onPreorder(event: FormEvent) {
    event.preventDefault()
    if (!product) return
    setBusy(true)
    setError(null)
    try {
      const result = await createCheckout({
        productSlug: product.slug,
        shippingMethod,
        pickupPointId: selectedPoint?.id,
        pickupPointName: selectedPoint?.name,
        pickupPointAddress: selectedPoint
          ? `${selectedPoint.address}, ${selectedPoint.zipcode} ${selectedPoint.city}`
          : undefined,
        fullName,
        email,
        phone: phone || undefined,
        address1,
        address2: address2 || undefined,
        postalCode,
        city,
      })
      window.location.assign(result.url)
    } catch (caught) {
      setError(shopError(caught))
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold text-ink-body">Shop</h1>
        <p className="text-ink-subtle">
          Klubbens egne ting. Du kan sige, at du er interesseret, eller
          forudbestille, når prisen er sat.
        </p>
      </div>

      {catalog === undefined && (
        <p role="status" className="text-ink-muted">
          Henter shoppen…
        </p>
      )}

      {product && (
        <article className="flex flex-col gap-4 rounded-xl border border-line-soft bg-surface p-4 sm:p-6">
          <div className="flex items-start gap-3">
            <div>
              {product.badge && (
                <p className="text-sm font-medium text-accent">
                  {product.badge}
                </p>
              )}
              <h2 className="text-xl font-semibold text-ink-body">
                {product.name}
              </h2>
              <p className="text-ink-muted">{product.summary}</p>
            </div>
          </div>

          {product.slug === 'meshcore-node-2027' && <MeshCoreGallery />}

          <ul className="list-disc space-y-1 pl-5 text-ink-body">
            {product.facts.map((fact) => (
              <li key={fact}>{fact}</li>
            ))}
          </ul>
          <div>
            <h3 className="font-medium text-ink-body">På vej</h3>
            <ul className="list-disc space-y-1 pl-5 text-ink-body">
              {product.lineup.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </div>

          <p className="text-lg font-medium text-ink-body">
            {product.priceOre === null
              ? 'Pris kommer'
              : `${formatOre(product.priceOre)} inkl. 25 % moms`}
          </p>
          {product.preorder && (
            <p className="text-ink-body">
              Forudbestilling. Du betaler hele beløbet nu. Forventet levering:{' '}
              {product.expectedDelivery ?? '2027'}.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white"
              onClick={() =>
                void setInterest({
                  productSlug: product.slug,
                  interested: !product.viewerInterested,
                })
              }
            >
              {product.viewerInterested
                ? 'Fjern min interesse'
                : 'Jeg er interesseret'}
            </button>
            <p className="text-ink-muted">
              {product.interestCount === 1
                ? '1 medlem er interesseret'
                : `${product.interestCount} medlemmer er interesseret`}
            </p>
          </div>

          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => void onPreorder(event)}
          >
            <h3 className="font-medium text-ink-body">Forudbestil</h3>
            {!product.priceOre && (
              <p className="text-ink-muted">
                Køb er lukket, indtil prisen er sat.
              </p>
            )}
            {product.priceOre !== null && !checkout?.checkoutEnabled && (
              <p className="text-ink-muted">
                Betaling er ikke åben endnu. Du kan stadig sige, at du er
                interesseret.
              </p>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm text-ink-muted">Fragt</legend>
              {shipping.map((method) => (
                <label key={method.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="fragt"
                    checked={shippingMethod === method.id}
                    onChange={() => {
                      setShippingMethod(method.id as ShippingId)
                      setPoints([])
                      setPickupPointId('')
                    }}
                  />
                  <span>
                    {method.label}
                    {method.priceOre === null
                      ? '. Fragtpris kommer'
                      : `. ${formatOre(method.priceOre)} inkl. 25 % moms`}
                  </span>
                </label>
              ))}
            </fieldset>

            {selectedShipping?.pickup && (
              <div className="flex flex-col gap-2">
                <label
                  className="text-sm text-ink-muted"
                  htmlFor="pakkeshop-postnr"
                >
                  Postnummer til pakkeshop
                </label>
                <div className="flex gap-2">
                  <input
                    id="pakkeshop-postnr"
                    value={zipcode}
                    onChange={(event) => setZipcode(event.target.value)}
                    className="min-h-11 flex-1 rounded-lg border border-line px-3"
                    inputMode="numeric"
                  />
                  <button
                    type="button"
                    className="min-h-11 rounded-lg border border-line-strong px-3"
                    onClick={() => void searchPickup()}
                  >
                    Find pakkeshop
                  </button>
                </div>
                {pickupMessage && (
                  <p className="text-sm text-ink-muted">{pickupMessage}</p>
                )}
                {points.length > 0 && (
                  <select
                    className="min-h-11 rounded-lg border border-line px-3"
                    value={pickupPointId}
                    onChange={(event) => setPickupPointId(event.target.value)}
                  >
                    <option value="">Vælg pakkeshop</option>
                    {points.map((point) => (
                      <option key={point.id} value={point.id}>
                        {point.name}, {point.address}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            <label className="text-sm text-ink-muted" htmlFor="shop-navn">
              Navn
            </label>
            <input
              id="shop-navn"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              className="min-h-11 rounded-lg border border-line px-3"
            />
            <label className="text-sm text-ink-muted" htmlFor="shop-email">
              E-mail
            </label>
            <input
              id="shop-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-11 rounded-lg border border-line px-3"
            />
            <label className="text-sm text-ink-muted" htmlFor="shop-telefon">
              Telefon
            </label>
            <input
              id="shop-telefon"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className="min-h-11 rounded-lg border border-line px-3"
            />
            <label className="text-sm text-ink-muted" htmlFor="shop-adresse">
              Adresse
            </label>
            <input
              id="shop-adresse"
              value={address1}
              onChange={(event) => setAddress1(event.target.value)}
              className="min-h-11 rounded-lg border border-line px-3"
            />
            <label className="text-sm text-ink-muted" htmlFor="shop-adresse2">
              Adresse linje 2
            </label>
            <input
              id="shop-adresse2"
              value={address2}
              onChange={(event) => setAddress2(event.target.value)}
              className="min-h-11 rounded-lg border border-line px-3"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-sm text-ink-muted" htmlFor="shop-postnr">
                  Postnummer
                </label>
                <input
                  id="shop-postnr"
                  value={postalCode}
                  onChange={(event) => setPostalCode(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-line px-3"
                />
              </div>
              <div>
                <label className="text-sm text-ink-muted" htmlFor="shop-by">
                  By
                </label>
                <input
                  id="shop-by"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  className="min-h-11 w-full rounded-lg border border-line px-3"
                />
              </div>
            </div>

            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={!canBuy || busy}
              className="min-h-11 rounded-lg bg-accent px-4 py-2 text-white disabled:opacity-50"
            >
              Forudbestil og betal
            </button>
          </form>
        </article>
      )}

      {orders && orders.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-ink-body">Dine ordrer</h2>
          <ul className="flex flex-col gap-2">
            {orders.map((order) => (
              <li
                key={order.id}
                className="rounded-lg border border-line-soft p-3 text-ink-body"
              >
                {order.productName}. {orderStatusLabel(order.status)}.{' '}
                {formatOre(order.amountOre)}
                {order.expectedDelivery
                  ? `. Forventet levering: ${order.expectedDelivery}`
                  : ''}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink-body">
          Når mobilnet og strøm falder ud
        </h2>
        <p className="text-ink-body">
          MeshCore-noden kan sende tekst mellem medlemmerne, når mobilnet og
          internet er nede. Klubben kan stadig nå hinanden på tur og på
          lejrpladsen.
        </p>
        <p className="text-ink-body">
          Myndighederne anbefaler, at du og din husstand kan klare jer i tre
          døgn. Til tre døgn skal du have 9 liter vand pr. person, altså 3 liter
          pr. person pr. døgn. Hav en FM-radio med batterier, håndsving eller
          solceller. Ved større strømafbrydelser kan telefonnet og internet gå
          ned.
        </p>
        <p className="text-ink-body">
          Tallene om tre døgn står på{' '}
          <a className="underline" href={SHOP_SOURCES.threeDays}>
            kriseinformation.dk
          </a>
          . Pjecen{' '}
          <a className="underline" href={SHOP_SOURCES.pamphlet}>
            Forberedt på kriser
          </a>{' '}
          ligger hos Styrelsen for Samfundssikkerhed. Beredskabsstyrelsen skrev
          om pjecen i 2024 på{' '}
          <a className="underline" href={SHOP_SOURCES.brsNews}>
            brs.dk
          </a>
          . Den danske beredskabsside på brs.dk peger nu på{' '}
          <a className="underline" href={SHOP_SOURCES.samsik}>
            samsik.dk
          </a>
          .
        </p>
        <p className="text-ink-body">
          Noden erstatter ikke 112 og ikke myndighedernes varsler. Ring 112 ved
          en akut nødsituation. Lyt til DR eller TV 2. S!RENEN er myndighedernes
          varsel på mobilen. Læs mere hos{' '}
          <a className="underline" href={SHOP_SOURCES.prepare}>
            Beredskabsstyrelsen
          </a>{' '}
          og om{' '}
          <a className="underline" href={SHOP_SOURCES.siren}>
            S!RENEN
          </a>
          .
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-ink-body">
          Et hobbyprojekt i klubben
        </h2>
        <p className="text-ink-body">
          Et hobbyprojekt i en privat klub, kun for medlemmer.
          Byggesæt/prototype, ikke et certificeret produkt.
        </p>
      </section>
    </main>
  )
}
