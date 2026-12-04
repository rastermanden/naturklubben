import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { games } from '../features/games/games'
import GamesPage from './GamesPage'

vi.mock('convex/react', () => ({
  useQuery: () => undefined,
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
}))

afterEach(cleanup)

describe('GamesPage', () => {
  it('viser kun et link per spil og ingen resultatlister (kort side på telefon)', () => {
    render(
      <MemoryRouter>
        <GamesPage />
      </MemoryRouter>,
    )

    expect(screen.getAllByRole('link')).toHaveLength(games.length)
    expect(screen.queryByText(/de bedste/)).toBeNull()
  })
})
