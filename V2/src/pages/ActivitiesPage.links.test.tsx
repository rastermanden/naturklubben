import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MEMBER_ONLY_TERM } from '../../convex/memberOnlyTerm'

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: false,
}))

vi.mock('convex/react', () => ({
  useConvexAuth: () => auth,
  useQuery: () => [
    {
      id: 'moenter',
      title: 'Design af Mønter',
      description: 'Klubbens mønter.',
      icon: 'footprints',
      sortOrder: 1,
      linkUrl: 'https://bral.dk',
      linkLabel: 'Læs om valutaen på bral.dk',
    },
    {
      id: 'btg',
      title: 'BøsseTennisGolf',
      description: 'Turneringen.',
      icon: 'footprints',
      sortOrder: 4,
      linkUrl: 'https://rastermanden.github.io/btg/',
      linkLabel: 'Se BøsseTennisGolf-siden',
    },
  ],
}))

import ActivitiesPage from './ActivitiesPage'

afterEach(() => {
  cleanup()
  auth.isAuthenticated = false
  auth.isLoading = false
})

function renderPage() {
  render(
    <MemoryRouter>
      <ActivitiesPage />
    </MemoryRouter>,
  )
}

describe('aktivitetslinks', () => {
  it('viser bral.dk for en gæst og ikke turneringslinket', () => {
    renderPage()
    expect(
      screen
        .getByRole('link', { name: /Læs om valutaen på bral.dk/ })
        .getAttribute('href'),
    ).toBe('https://bral.dk')
    expect(
      screen.queryByRole('link', { name: /Se BøsseTennisGolf-siden/ }),
    ).toBeNull()
    expect(screen.queryByRole('link', { name: /Lyd/ })).toBeNull()
    expect(document.body.textContent ?? '').not.toMatch(MEMBER_ONLY_TERM)
  })

  it('viser turneringslinket for et medlem', () => {
    auth.isAuthenticated = true
    renderPage()
    expect(
      screen
        .getByRole('link', { name: /Se BøsseTennisGolf-siden/ })
        .getAttribute('href'),
    ).toBe('https://rastermanden.github.io/btg/')
    expect(screen.getByRole('link', { name: /Lyd/ })).toBeTruthy()
  })
})
