import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { NewGameScore } from '../types'

const submit = vi.hoisted(() => ({
  mutate: vi.fn<(result: NewGameScore) => void>(),
  isPending: false,
  isError: false,
  isSuccess: false,
}))

vi.mock('../useGameScores', () => ({
  useSubmitScore: () => submit,
  usePersonalBest: () => ({ data: null }),
  usePlayerId: () => 'spiller-1',
}))

import { HornfiskGame } from './HornfiskGame'

afterEach(() => {
  cleanup()
  submit.mutate.mockReset()
  vi.useRealTimers()
})

function start() {
  render(<HornfiskGame />)
  fireEvent.click(screen.getByRole('button', { name: 'Start' }))
  return screen.getByRole('button', { name: /Kast/ })
}

describe('HornfiskGame', () => {
  it('starter først ved Start, og knappen er låst før', () => {
    render(<HornfiskGame />)
    expect(screen.getByText('Hornfisketur')).toBeTruthy()
    const button = screen.getByRole('button', { name: /Kast/ })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(button.hasAttribute('disabled')).toBe(false)
  })

  it('et tryk med touch tæller én gang, og Ctrl med mellemrum ignoreres', () => {
    const button = start()
    fireEvent.keyDown(window, { key: ' ', ctrlKey: true })
    expect(button.textContent).toContain('Kast')
    // Kast holdes nede og slippes straks: for kort, kastet venter.
    fireEvent.pointerDown(button, { button: 0, pointerId: 1 })
    fireEvent.pointerUp(button, { button: 0, pointerId: 1 })
    fireEvent.click(button, { detail: 1 })
    expect(button.textContent).toContain('Kast')
  })

  it('kaster med tastatur, selv når knappen har fokus, og spoler bagefter', () => {
    vi.useFakeTimers()
    const button = start()
    button.focus()
    fireEvent.keyDown(button, { key: ' ' })
    fireEvent.keyDown(button, { key: ' ', repeat: true })
    act(() => {
      vi.advanceTimersByTime(400)
    })
    fireEvent.keyUp(button, { key: ' ' })
    expect(screen.getByRole('button', { name: /Spol/ })).toBeTruthy()
  })

  it('melder fasen til skærmlæsere', () => {
    start()
    expect(screen.getByRole('status').textContent).toContain('kaste')
  })
})
