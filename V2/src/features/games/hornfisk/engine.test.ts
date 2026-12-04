import { describe, expect, it } from 'vitest'
import {
  HORNFISK_MAX_FISH,
  HORNFISK_MAX_GRAMS,
  HORNFISK_MIN_GRAMS,
  TENSION_GRACE_S,
  pressButton,
  releaseButton,
  startHornfisk,
  stepHornfisk,
  type HornfiskState,
} from './engine'

const DT = 0.05

function run(state: HornfiskState, seconds: number, rng = () => 0) {
  let s = state
  const steps = Math.round(seconds / DT)
  for (let i = 0; i < steps; i += 1) s = stepHornfisk(s, DT, rng)
  return s
}

/** Et spillet fra kast til bid med rng 0: bid så tidligt som muligt. */
function toBite(): HornfiskState {
  let s = startHornfisk(() => 0.5)
  s = pressButton(s)
  s = run(s, 0.3)
  s = releaseButton(s)
  s = run(s, DT)
  expect(s.phase).toBe('reel')
  // Stimen ligger, hvor blinket landede, så bidet kommer ved minimum.
  s = { ...s, shoalCenter: s.lure, shoalTimer: 100 }
  s = pressButton(s)
  s = run(s, 0.5)
  expect(s.phase).toBe('bite')
  return s
}

describe('tilslag', () => {
  it('mister fisken, hvis tilslaget kommer før 0,4 sekunder efter bidet', () => {
    let s = toBite()
    s = run(s, 0.3)
    s = pressButton(s)
    expect(s.phase).toBe('cast')
    expect(s.fish).toBe(0)
    expect(s.event?.kind).toBe('early')
  })

  it('mister fisken, hvis tilslaget udebliver i 1,2 sekunder', () => {
    let s = toBite()
    s = run(s, 1.25)
    expect(s.phase).toBe('cast')
    expect(s.event?.kind).toBe('late')
  })

  it('tager imod tilslag mellem 0,4 og 1,2 sekunder', () => {
    let s = toBite()
    s = run(s, 0.4)
    s = pressButton(s)
    expect(s.phase).toBe('drill')
  })

  it('tager også imod tilslag ved 1,2 sekunder', () => {
    let s = toBite()
    // toBite lader bidet komme 0,05 sekunder inde i det sidste skridt.
    s = run(s, 1.15)
    expect(s.phaseTime).toBeCloseTo(1.2, 6)
    s = pressButton(s)
    expect(s.phase).toBe('drill')
  })
})

describe('drill', () => {
  function drill(): HornfiskState {
    let s = toBite()
    s = run(s, 0.4)
    return releaseButton(pressButton(s))
  }

  it('mister fisken, når linen holdes for stram', () => {
    let s = pressButton(drill())
    s = run(s, 1.5)
    expect(s.phase).toBe('cast')
    expect(s.event?.kind).toBe('tight')
    expect(s.fish).toBe(0)
  })

  it('mister fisken, når linen er for slap', () => {
    let s = drill()
    s = run(s, 1.5)
    expect(s.phase).toBe('cast')
    expect(s.event?.kind).toBe('slack')
  })

  it('giver grænsen en frist, før fisken slipper', () => {
    let s = drill()
    s = run(s, TENSION_GRACE_S / 2)
    expect(s.phase).toBe('drill')
  })

  it('lander fisken med 150 til 900 gram, når linen holdes i det grønne', () => {
    // Pulsér knappen så spændingen holder sig i båndet til drillen er slut.
    let s = drill()
    for (let i = 0; i < 100 && s.phase === 'drill'; i += 1) {
      s = s.tension < 0.55 ? pressButton(s) : releaseButton(s)
      s = stepHornfisk(s, DT, () => 0)
    }
    expect(s.fish).toBe(1)
    expect(s.score).toBe(HORNFISK_MIN_GRAMS)
    const heavy = HORNFISK_MAX_GRAMS
    expect(heavy).toBe(900)
  })
})

describe('loftet over fisk', () => {
  /** Perfekt spil: hurtigste kast, bid, tilslag og drill, om og om igen. */
  function perfectRound(rng: () => number) {
    let s = startHornfisk(() => 0.5)
    let guard = 0
    while (s.status === 'playing' && guard < 5000) {
      guard += 1
      if (s.phase === 'cast' && s.holding && !s.charging) s = releaseButton(s)
      else if (s.phase === 'cast' && !s.holding) s = pressButton(s, rng)
      else if (s.phase === 'cast' && s.phaseTime >= 0.3 - 1e-6)
        s = releaseButton(s)
      else if (s.phase === 'reel') {
        s = { ...s, shoalCenter: s.lure, shoalTimer: 100 }
        if (!s.holding) s = pressButton(s, rng)
      } else if (s.phase === 'bite' && s.phaseTime >= 0.4 - 1e-6)
        s = pressButton(s, rng)
      else if (s.phase === 'drill') {
        s = s.tension < 0.55 ? pressButton(s, rng) : releaseButton(s)
      }
      s = stepHornfisk(s, DT, rng)
    }
    return s
  }

  it('nås af et perfekt parti og overskrides ikke', () => {
    // rng 0 giver kortest drill (2 s), letteste fisk og tidligst muligt bid.
    const s = perfectRound(() => 0)
    expect(s.status).toBe('over')
    expect(s.fish).toBe(HORNFISK_MAX_FISH)
  })

  it('overskrides ikke af et parti med længere drill', () => {
    const s = perfectRound(() => 0.05)
    expect(s.fish).toBeLessThanOrEqual(HORNFISK_MAX_FISH)
    expect(s.fish).toBeGreaterThan(0)
    expect(s.score).toBeGreaterThanOrEqual(s.fish * HORNFISK_MIN_GRAMS)
    expect(s.score).toBeLessThanOrEqual(s.fish * HORNFISK_MAX_GRAMS)
  })
})

describe('uret', () => {
  it('slutter partiet efter præcis 60 sekunder', () => {
    const s = run(startHornfisk(), 61)
    expect(s.status).toBe('over')
    expect(s.elapsedSeconds).toBe(60)
  })
})
