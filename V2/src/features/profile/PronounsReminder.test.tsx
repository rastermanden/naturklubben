import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PronounsReminder } from './PronounsReminder'

const mocks = vi.hoisted(() => ({
  unread: [] as Array<{ id: string }>,
}))

vi.mock('../auth/useCurrentProfile', () => ({
  useCurrentProfile: () => ({ profile: { _id: 'u1', pronouns: undefined } }),
}))
vi.mock('../announcements/useFeatureAnnouncements', () => ({
  useFeatureAnnouncements: () => ({
    unread: mocks.unread,
    isLoading: false,
  }),
}))

afterEach(cleanup)

function renderAt(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <PronounsReminder />
    </MemoryRouter>,
  )
}

describe('PronounsReminder: ét banner ad gangen', () => {
  it('viser påmindelsen, når der ingen ulæste nyheder er', () => {
    mocks.unread = []
    renderAt('/')
    expect(screen.getByText('Hvad er dine pronominer?')).toBeTruthy()
  })

  it('venter, mens "Nyt i appen"-banneret vises', () => {
    mocks.unread = [{ id: 'a' }]
    renderAt('/')
    expect(screen.queryByText('Hvad er dine pronominer?')).toBeNull()
  })

  it('vises på Nyheder, hvor nyhedsbanneret er skjult', () => {
    mocks.unread = [{ id: 'a' }]
    renderAt('/nyheder')
    expect(screen.getByText('Hvad er dine pronominer?')).toBeTruthy()
  })
})
