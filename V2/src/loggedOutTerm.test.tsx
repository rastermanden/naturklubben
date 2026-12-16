import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getFunctionName } from 'convex/server'
import { MemoryRouter } from 'react-router-dom'
import { MEMBER_ONLY_TERM } from '../convex/memberOnlyTerm'
import { ThemeProvider } from './features/theme/ThemeProvider'

vi.mock('convex/react', () => ({
  useConvexAuth: () => ({ isAuthenticated: false, isLoading: false }),
  useQuery: (query: unknown, args: unknown) => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query as never)
    if (name === 'calendar:activities') {
      return [
        {
          id: 'safe',
          title: 'Hornfisk',
          description: 'Ture ved kysten.',
          icon: null,
          sortOrder: 1,
          linkUrl: 'https://bral.dk',
          linkLabel: 'Læs om valutaen på bral.dk',
        },
        {
          id: 'hidden',
          title: 'BøsseTennisGolf',
          description: 'bøsse tennis golf og bøsse-tennis.',
          icon: null,
          sortOrder: 2,
          linkUrl: 'https://example.test/bossetennis',
          linkLabel: 'Se BøsseTennisGolf-siden',
        },
      ]
    }
    if (name === 'calendar:publicEvents') {
      return [
        {
          id: 'open',
          title: 'Åben tur',
          description: 'En tur i skoven.',
          location: 'Skoven',
          startAt: Date.UTC(2026, 5, 1, 10),
          endAt: null,
        },
        {
          id: 'hidden-event',
          title: 'bossetennis om søndagen',
          description: 'Bøssetennisgolf',
          location: 'bøsse-tennis',
          startAt: Date.UTC(2026, 5, 2, 10),
          endAt: null,
        },
      ]
    }
    return []
  },
  useMutation: () => vi.fn(),
  useAction: () => vi.fn(),
}))

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ setSession: vi.fn(), signOut: vi.fn() }),
}))

import App from './App'

const PUBLIC_PATHS = [
  '/',
  '/aktiviteter',
  '/kalender/offentlig',
  '/login',
  '/opret',
  '/glemt-adgangskode',
  '/ny-adgangskode',
  '/velkommen',
  '/konto-slettet',
  '/datapolitik',
  '/proevemedlemskab',
  '/aktiviteter/btg-turnering',
]

afterEach(() => {
  cleanup()
  document.body.replaceChildren()
  document.title = ''
})

function renderLoggedOut(path: string) {
  const root = document.createElement('div')
  root.id = 'root'
  document.body.appendChild(root)
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </ThemeProvider>,
    { container: root },
  )
  return root
}

function assertTermAbsent(root: HTMLElement) {
  expect(root.textContent ?? '').not.toMatch(MEMBER_ONLY_TERM)
  expect(root.innerHTML).not.toMatch(MEMBER_ONLY_TERM)
  expect(document.title).not.toMatch(MEMBER_ONLY_TERM)
}

describe('gæst ser ikke medlemsudtrykket', () => {
  it.each(PUBLIC_PATHS)('udelader det på %s', (path) => {
    const root = renderLoggedOut(path)
    assertTermAbsent(root)
  })

  it('viser de øvrige aktiviteter på forsiden og aktivitetssiden', () => {
    renderLoggedOut('/')
    expect(screen.getByRole('heading', { name: 'Hornfisk' })).toBeTruthy()
    cleanup()
    document.body.replaceChildren()

    renderLoggedOut('/aktiviteter')
    expect(screen.getByRole('heading', { name: 'Hornfisk' })).toBeTruthy()
    expect(
      screen.getByRole('link', { name: /Læs om valutaen på bral.dk/ }),
    ).toBeTruthy()
    expect(
      screen.queryByRole('link', { name: /Se BøsseTennisGolf-siden/ }),
    ).toBeNull()
    expect(screen.queryByRole('link', { name: /BTG turnering/ })).toBeNull()
  })

  it('viser de øvrige åbne ture', () => {
    renderLoggedOut('/kalender/offentlig')
    expect(screen.getByRole('heading', { name: 'Åben tur' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: /bossetennis/i })).toBeNull()
  })
})
