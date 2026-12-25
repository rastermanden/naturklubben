/**
 * Produkter i klubshoppen.
 *
 * Listen er kode, ikke indhold i databasen. Et nyt produkt føjes til her.
 * Prisen sætter en administrator i `shopProductSettings`, så et produkt kan
 * vises, før prisen er kendt.
 */

export type ShopProduct = {
  slug: string
  name: string
  badge: string | null
  summary: string
  facts: readonly string[]
  lineup: readonly string[]
  plannedYear: number | null
  /** Standardtekst for forventet levering, indtil admin retter den. */
  defaultExpectedDelivery: string | null
  preorder: boolean
}

export const SHOP_PRODUCTS: readonly ShopProduct[] = [
  {
    slug: 'meshcore-node-2027',
    name: 'Naturklubbens egen MeshCore-node',
    badge: 'Nyhed 2027',
    summary:
      'En lille radio, der sender tekstbeskeder over LoRa, også når mobilnet og internet er nede.',
    facts: [
      'Sender tekstbeskeder over LoRa uden mobilnet og uden internet.',
      'Kører MeshCore-firmware på EU868-båndet.',
      'Bygget med nRF52840 og SX1262.',
      'Har GPS, en lille skærm, en buzzer og en fysisk knap.',
      'Sidder i et vejrbestandigt 3D-printet kabinet med karabinøje og præget bladlogo.',
      'Klubbens grønne farver og logo står også på printpladen.',
    ],
    lineup: [
      'Håndholdte Companion-noder til medlemmer.',
      'En solcelle-Repeater på lejrpladsen i Småland.',
    ],
    plannedYear: 2027,
    defaultExpectedDelivery: '2027',
    preorder: true,
  },
]

export function shopProductBySlug(slug: string): ShopProduct | null {
  return SHOP_PRODUCTS.find((product) => product.slug === slug) ?? null
}
