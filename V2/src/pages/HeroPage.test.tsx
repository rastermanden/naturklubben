import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import HeroPage from './HeroPage'

const auth = vi.hoisted(() => ({
  isAuthenticated: false,
  isLoading: false,
}))

vi.mock('convex/react', () => ({
  useQuery: () => [],
  useConvexAuth: () => auth,
}))

afterEach(() => {
  cleanup()
  auth.isAuthenticated = false
  auth.isLoading = false
})

function renderHero() {
  render(
    <MemoryRouter>
      <HeroPage />
    </MemoryRouter>,
  )
}

function expectFilm() {
  const video = document.querySelector('video')
  expect(video).toBeTruthy()
  expect(video?.hasAttribute('controls')).toBe(true)
  expect(video?.muted).toBe(true)
  expect(video?.playsInline).toBe(true)
  expect(video?.preload).toBe('metadata')
  expect(video?.autoplay).toBe(false)
  expect(video?.hasAttribute('autoplay')).toBe(false)
  expect(video?.poster).toContain('film/poster.jpg')
  expect(video?.querySelector('source')?.getAttribute('src')).toContain(
    'film/naturklubben.mp4',
  )
  expect(video?.querySelector('source')?.getAttribute('type')).toBe('video/mp4')
  expect(video?.className).toContain('aspect-video')
  expect(screen.getByText(/Tryk på play/)).toBeTruthy()
}

describe('HeroPage', () => {
  it('viser filmen for en gæst uden at starte den', () => {
    renderHero()
    expectFilm()
    expect(screen.getByRole('link', { name: 'Log ind' })).toBeTruthy()
  })

  it('viser den samme film for et medlem', () => {
    auth.isAuthenticated = true
    renderHero()
    expectFilm()
    expect(screen.getByRole('link', { name: 'Gå til kalender' })).toBeTruthy()
  })
})
