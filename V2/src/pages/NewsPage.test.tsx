import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { getFunctionName } from 'convex/server'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import App from '../App'
import { resetFeatureAnnouncementDelivery } from '../features/announcements/useFeatureAnnouncements'
import { ThemeProvider } from '../features/theme/ThemeProvider'
import NewsPage from './NewsPage'

interface AnnouncementRow {
  id: Id<'featureAnnouncements'>
  slug: string
  title: string
  body: string
  path?: string
  releasedAt: number
  isRead: boolean
}

const mocks = vi.hoisted(() => ({
  authState: { isAuthenticated: true, isLoading: false },
  announcements: [] as AnnouncementRow[],
  markRead: vi.fn(),
  requestDelivery: vi.fn(),
}))

vi.mock('convex/react', () => ({
  useConvexAuth: () => mocks.authState,
  useQuery: (query: unknown, args: unknown) => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query as never)
    if (name === 'announcements:list') return mocks.announcements
    if (name === 'announcements:pushEnabled') return true
    if (name === 'calendar:activities') return []
    if (name === 'members:me') {
      return {
        _id: 'profile-1' as Id<'profiles'>,
        fullName: 'Test Medlem',
        isAdmin: false,
        pronouns: 'de/dem',
      }
    }
    return undefined
  },
  useMutation: (mutation: unknown) => {
    const name = getFunctionName(mutation as never)
    if (name === 'announcements:markRead') return mocks.markRead
    if (name === 'announcements:requestDelivery') return mocks.requestDelivery
    return vi.fn()
  },
  useAction: () => vi.fn(),
}))

vi.mock('@convex-dev/auth/react', () => ({
  useAuthActions: () => ({ setSession: vi.fn(), signOut: vi.fn() }),
}))

const ANNOUNCEMENTS: AnnouncementRow[] = [
  {
    id: 'ann-1' as Id<'featureAnnouncements'>,
    slug: 'mad-og-indkoeb',
    title: 'Skriv madønsker til en tur',
    body: 'Åbn turen i kalenderen og skriv pålæg, brød eller snacks på listen.',
    path: 'kalender',
    releasedAt: Date.UTC(2026, 10, 20),
    isRead: false,
  },
  {
    id: 'ann-2' as Id<'featureAnnouncements'>,
    slug: 'galleri-video',
    title: 'Nu kan du lægge videoer i galleriet',
    body: 'Under Billeder kan du nu lægge videoer op på op til 50 MB.',
    path: 'billeder',
    releasedAt: Date.UTC(2026, 10, 18),
    isRead: true,
  },
]

beforeEach(() => {
  resetFeatureAnnouncementDelivery()
  mocks.authState = { isAuthenticated: true, isLoading: false }
  mocks.announcements = ANNOUNCEMENTS
  mocks.markRead.mockReset()
  mocks.markRead.mockImplementation(
    async ({ announcementIds }: { announcementIds: string[] }) => {
      const readSet = new Set(announcementIds)
      mocks.announcements = mocks.announcements.map((item) =>
        readSet.has(item.id) ? { ...item, isRead: true } : item,
      )
      return null
    },
  )
  mocks.requestDelivery.mockReset()
  mocks.requestDelivery.mockResolvedValue(null)
})

afterEach(() => {
  cleanup()
  resetFeatureAnnouncementDelivery()
})

describe('NewsPage', () => {
  it('viser hele listen med titel, dato, brødtekst og Ny-mærke', () => {
    render(
      <MemoryRouter initialEntries={['/nyheder']}>
        <NewsPage />
      </MemoryRouter>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Nyheder' }),
    ).toBeTruthy()
    for (const item of ANNOUNCEMENTS) {
      expect(
        screen.getByRole('heading', { level: 2, name: item.title }),
      ).toBeTruthy()
      expect(screen.getByText(item.body)).toBeTruthy()
    }
    expect(screen.getByText('20. november 2026')).toBeTruthy()
    expect(screen.getByText('18. november 2026')).toBeTruthy()
    expect(screen.getByText('Ny')).toBeTruthy()
    expect(screen.getAllByRole('link', { name: 'Prøv den' })).toHaveLength(2)
  })

  it('viser kun de fem nyeste og resten bag Vis flere', () => {
    mocks.announcements = Array.from({ length: 8 }, (_, i) => ({
      id: `ann-${i}` as Id<'featureAnnouncements'>,
      slug: `nyhed-${i}`,
      title: `Nyhed ${i}`,
      body: `Tekst ${i}`,
      releasedAt: Date.UTC(2026, 10, 20 - i),
      isRead: true,
    }))
    render(
      <MemoryRouter initialEntries={['/nyheder']}>
        <NewsPage />
      </MemoryRouter>,
    )

    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(5)
    expect(screen.queryByText('Nyhed 5')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Vis flere (3)' }))
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(8)
    expect(screen.queryByRole('button', { name: /Vis flere/ })).toBeNull()
  })

  it('skjuler aldrig en ulæst nyhed bag Vis flere', () => {
    mocks.announcements = Array.from({ length: 8 }, (_, i) => ({
      id: `ann-${i}` as Id<'featureAnnouncements'>,
      slug: `nyhed-${i}`,
      title: `Nyhed ${i}`,
      body: `Tekst ${i}`,
      releasedAt: Date.UTC(2026, 10, 20 - i),
      isRead: i !== 6,
    }))
    render(
      <MemoryRouter initialEntries={['/nyheder']}>
        <NewsPage />
      </MemoryRouter>,
    )

    expect(screen.getByText('Nyhed 6')).toBeTruthy()
    expect(screen.queryByText('Nyhed 7')).toBeNull()
  })

  it('markerer ulæste nyheder som læst når siden forlades', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/nyheder']}>
        <NewsPage />
      </MemoryRouter>,
    )

    expect(mocks.markRead).not.toHaveBeenCalled()
    unmount()

    await waitFor(() => {
      expect(mocks.markRead).toHaveBeenCalledWith({
        announcementIds: ['ann-1'],
      })
    })
  })
})

describe('Forside og Nyheder i app-shellen', () => {
  it('skjuler brødtekst på forsiden, viser notifikation med link til /nyheder og skjuler notifikationen på /nyheder', async () => {
    render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </ThemeProvider>,
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Naturklubben' }),
    ).toBeTruthy()
    expect(
      screen.getByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeTruthy()
    expect(screen.getByText('Der er 1 nyhed, du ikke har set.')).toBeTruthy()
    expect(screen.queryByText(ANNOUNCEMENTS[0].body)).toBeNull()
    expect(screen.queryByText(ANNOUNCEMENTS[0].title)).toBeNull()
    expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('link', { name: 'Se nyheder' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Nyheder' }),
    ).toBeTruthy()
    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
    expect(screen.getByText(ANNOUNCEMENTS[0].title)).toBeTruthy()
    expect(screen.getByText(ANNOUNCEMENTS[0].body)).toBeTruthy()
    expect(screen.getByText(ANNOUNCEMENTS[1].title)).toBeTruthy()
    expect(screen.getByText(ANNOUNCEMENTS[1].body)).toBeTruthy()
  })

  it('lukker notifikationen fra forsiden via markRead og fjerner den', async () => {
    const view = render(
      <ThemeProvider>
        <MemoryRouter initialEntries={['/']}>
          <App />
        </MemoryRouter>
      </ThemeProvider>,
    )

    expect(mocks.markRead).not.toHaveBeenCalled()

    fireEvent.click(
      screen.getByRole('button', { name: 'Luk notifikation om nyt i appen' }),
    )
    await waitFor(() =>
      expect(mocks.markRead).toHaveBeenCalledWith({
        announcementIds: ['ann-1'],
      }),
    )

    rerenderInApp(view.rerender)
    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
  })
})

function rerenderInApp(rerender: (ui: React.ReactElement) => void) {
  rerender(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </ThemeProvider>,
  )
}
