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
import type { Id } from '../../../convex/_generated/dataModel'
import { FeatureAnnouncementBanner } from './FeatureAnnouncementBanner'
import { resetFeatureAnnouncementDelivery } from './useFeatureAnnouncements'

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
  announcements: undefined as AnnouncementRow[] | undefined,
  markRead: vi.fn(),
  requestDelivery: vi.fn(),
}))

vi.mock('convex/react', () => ({
  useConvexAuth: () => mocks.authState,
  useQuery: (query: unknown, args: unknown) => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query as never)
    if (name === 'announcements:list') return mocks.announcements
    return undefined
  },
  useMutation: (mutation: unknown) => {
    const name = getFunctionName(mutation as never)
    if (name === 'announcements:markRead') return mocks.markRead
    if (name === 'announcements:requestDelivery') return mocks.requestDelivery
    return vi.fn()
  },
}))

const SAMPLE_ANNOUNCEMENTS: AnnouncementRow[] = [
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
    isRead: false,
  },
  {
    id: 'ann-3' as Id<'featureAnnouncements'>,
    slug: 'lyd-mp3',
    title: 'Nu kan du lægge lydfiler op og afspille dem',
    body: 'Under Aktiviteter finder du nu Lyd til mp3-filer.',
    path: 'lyd',
    releasedAt: Date.UTC(2026, 10, 15),
    isRead: true,
  },
]

function renderBanner(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <FeatureAnnouncementBanner />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  resetFeatureAnnouncementDelivery()
  mocks.authState = { isAuthenticated: true, isLoading: false }
  mocks.announcements = SAMPLE_ANNOUNCEMENTS
  mocks.markRead.mockReset()
  mocks.markRead.mockResolvedValue(null)
  mocks.requestDelivery.mockReset()
  mocks.requestDelivery.mockResolvedValue(null)
})

afterEach(() => {
  cleanup()
  resetFeatureAnnouncementDelivery()
})

describe('FeatureAnnouncementBanner', () => {
  it('viser kun en kort notifikation uden nyhedstekst ved én ulæst nyhed', () => {
    mocks.announcements = [SAMPLE_ANNOUNCEMENTS[0]]
    renderBanner('/')

    const region = screen.getByRole('complementary', { name: 'Nyt i appen' })
    expect(region).toBeTruthy()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Nyt i appen' }),
    ).toBeTruthy()
    expect(screen.getByText('Der er 1 nyhed, du ikke har set.')).toBeTruthy()

    expect(screen.queryByText(SAMPLE_ANNOUNCEMENTS[0].title)).toBeNull()
    expect(screen.queryByText(SAMPLE_ANNOUNCEMENTS[0].body)).toBeNull()
    expect(screen.queryByText('Prøv den')).toBeNull()

    const link = screen.getByRole('link', { name: 'Se nyheder' })
    expect(link.getAttribute('href')).toBe('/nyheder')
    expect(link.className).toContain('min-h-11')
  })

  it('viser antal uden brødtekster når der er flere ulæste nyheder', () => {
    renderBanner('/')

    expect(screen.getByText('Der er 2 nyheder, du ikke har set.')).toBeTruthy()
    for (const item of SAMPLE_ANNOUNCEMENTS) {
      expect(screen.queryByText(item.title)).toBeNull()
      expect(screen.queryByText(item.body)).toBeNull()
    }
  })

  it('har tastatur- og skærmlæservenlig luk-knap med mindst min-h-11 trykflade', () => {
    renderBanner('/')

    const button = screen.getByRole('button', {
      name: 'Luk notifikation om nyt i appen',
    }) as HTMLButtonElement
    expect(button.type).toBe('button')
    expect(button.tabIndex).toBe(0)
    expect(button.className).toContain('min-h-11')
    expect(button.textContent).toBe('Luk')

    button.focus()
    expect(document.activeElement).toBe(button)
  })

  it('lukker notifikationen via markRead og dukker først op igen ved nye ulæste nyheder', async () => {
    const { rerender } = renderBanner('/')

    fireEvent.click(
      screen.getByRole('button', { name: 'Luk notifikation om nyt i appen' }),
    )

    await waitFor(() => {
      expect(mocks.markRead).toHaveBeenCalledWith({
        announcementIds: ['ann-1', 'ann-2'],
      })
    })

    mocks.announcements = SAMPLE_ANNOUNCEMENTS.map((item) => ({
      ...item,
      isRead: true,
    }))
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <FeatureAnnouncementBanner />
      </MemoryRouter>,
    )
    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()

    mocks.announcements = [
      {
        id: 'ann-4' as Id<'featureAnnouncements'>,
        slug: 'ny-funktion',
        title: 'Helt ny funktion',
        body: 'Beskrivelse af ny funktion.',
        releasedAt: Date.UTC(2026, 10, 29),
        isRead: false,
      },
      ...mocks.announcements,
    ]
    rerender(
      <MemoryRouter initialEntries={['/']}>
        <FeatureAnnouncementBanner />
      </MemoryRouter>,
    )
    expect(
      screen.getByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeTruthy()
    expect(screen.getByText('Der er 1 nyhed, du ikke har set.')).toBeTruthy()
  })

  it('forhindrer dobbeltkald mens lukning er i gang og genaktiverer knappen ved fejl', async () => {
    let rejectMarkRead!: (error: Error) => void
    mocks.markRead.mockImplementationOnce(
      () =>
        new Promise((_resolve, reject) => {
          rejectMarkRead = reject
        }),
    )
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})

    renderBanner('/')
    const button = screen.getByRole('button', {
      name: 'Luk notifikation om nyt i appen',
    }) as HTMLButtonElement

    fireEvent.click(button)
    expect(button.disabled).toBe(true)
    fireEvent.click(button)
    expect(mocks.markRead).toHaveBeenCalledTimes(1)

    rejectMarkRead(new Error('Netværksfejl'))
    await waitFor(() => expect(button.disabled).toBe(false))
    expect(
      screen.getByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeTruthy()
    consoleError.mockRestore()
  })

  it('skjuler notifikationen på /nyheder, /nyheder/ og /Nyheder men kalder stadig requestDelivery', () => {
    for (const path of ['/nyheder', '/nyheder/', '/Nyheder']) {
      cleanup()
      resetFeatureAnnouncementDelivery()
      mocks.requestDelivery.mockClear()

      renderBanner(path)

      expect(
        screen.queryByRole('complementary', { name: 'Nyt i appen' }),
      ).toBeNull()
      expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)
    }
  })

  it('skjuler notifikationen på /chat, så chatten beholder skærmhøjden, men kalder stadig requestDelivery', () => {
    renderBanner('/chat')

    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
    expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)
  })

  it('skjuler notifikationen på /admin/chat, så admin-chatten også beholder skærmhøjden', () => {
    renderBanner('/admin/chat/')

    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
    expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)
  })

  it('skjuler notifikationen mens nyheder hentes så intet blinker forbi', () => {
    mocks.announcements = undefined
    renderBanner('/')

    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
    expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)
  })

  it('kalder requestDelivery når der ikke er ulæste nyheder', () => {
    mocks.announcements = [SAMPLE_ANNOUNCEMENTS[2]]
    renderBanner('/')

    expect(
      screen.queryByRole('complementary', { name: 'Nyt i appen' }),
    ).toBeNull()
    expect(mocks.requestDelivery).toHaveBeenCalledTimes(1)
  })
})
