import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getFunctionName } from 'convex/server'

const mocks = vi.hoisted(() => ({
  catalog: {
    products: [
      {
        slug: 'meshcore-node-2027',
        name: 'Naturklubbens egen MeshCore-node',
        badge: 'Nyhed 2027',
        summary: 'En lille radio.',
        facts: [
          'Sender tekstbeskeder over LoRa uden mobilnet og uden internet.',
        ],
        lineup: ['Håndholdte Companion-noder til medlemmer.'],
        plannedYear: 2027,
        defaultExpectedDelivery: '2027',
        preorder: true,
        priceOre: null as number | null,
        expectedDelivery: '2027',
        interestCount: 2,
        viewerInterested: false,
      },
    ],
    shipping: [
      {
        id: 'dao_pickup',
        label: 'DAO pakkeshop',
        pickup: true,
        carrier: 'dao',
        isDefault: true,
        priceOre: null as number | null,
      },
    ],
  },
}))

vi.mock('convex/react', () => ({
  useQuery: (query: unknown) => {
    const name = getFunctionName(query as never)
    if (name === 'shop:catalog') return mocks.catalog
    if (name === 'shopCheckout:checkoutStatus') {
      return { checkoutEnabled: false, pickupSearchEnabled: false }
    }
    if (name === 'shop:myOrders') return []
    return undefined
  },
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
}))

import ShopPage from './ShopPage'

afterEach(cleanup)

describe('ShopPage', () => {
  it('viser nyheden, prisen der kommer, og at køb er lukket uden pris', () => {
    render(
      <MemoryRouter>
        <ShopPage />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Shop' })).toBeTruthy()
    expect(screen.getByText('Nyhed 2027')).toBeTruthy()
    expect(screen.getByText('Pris kommer')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Jeg er interesseret' }),
    ).toBeTruthy()
    expect(screen.getByText('2 medlemmer er interesseret')).toBeTruthy()
    expect(
      screen.getByText('Køb er lukket, indtil prisen er sat.'),
    ).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Forudbestil og betal' }),
    ).toHaveProperty('disabled', true)
    expect(screen.getAllByText(/tre døgn/).length).toBeGreaterThan(0)
    expect(screen.getByText(/9 liter vand/)).toBeTruthy()
    expect(
      screen.getByText(
        'Et hobbyprojekt i en privat klub, kun for medlemmer. Byggesæt/prototype, ikke et certificeret produkt.',
      ),
    ).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/CE-mærk/i)
    for (const alt of [
      'MeshCore-enhed i 3D-printet kabinet',
      'Printplade set fra oversiden',
      'Printplade set fra undersiden',
    ]) {
      const img = screen.getByAltText(alt) as HTMLImageElement
      expect(img.getAttribute('src')).toMatch(/shop\/meshcore\/.+\.webp$/)
      expect(img.getAttribute('width')).toBe('1200')
      expect(img.getAttribute('height')).toBeTruthy()
    }
    expect(screen.getByText(/Visualisering af prototype/)).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'På vej' })).toBeTruthy()
    expect(screen.getByText(/Ring 112/)).toBeTruthy()
  })

  it('viser ingen CE-mærkningstekst', () => {
    render(
      <MemoryRouter>
        <ShopPage />
      </MemoryRouter>,
    )
    expect(screen.queryByText(/CE/)).toBeNull()
    expect(
      screen.queryByRole('link', { name: /CE-mærkning|produktsikkerhed/ }),
    ).toBeNull()
  })
})
