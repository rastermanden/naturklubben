import {
  HORNFISK_BITE_MIN_S,
  HORNFISK_CAST_MIN_S,
  HORNFISK_DRILL_MAX_S,
  HORNFISK_DRILL_MIN_S,
  HORNFISK_DURATION_SECONDS,
  HORNFISK_MAX_FISH,
  HORNFISK_MAX_GRAMS,
  HORNFISK_MIN_GRAMS,
  HORNFISK_STRIKE_MAX_S,
  HORNFISK_STRIKE_MIN_S,
  hornfiskScoreIsPlausible,
} from '../../../../convex/hornfiskRules'

export {
  HORNFISK_BITE_MIN_S,
  HORNFISK_CAST_MIN_S,
  HORNFISK_DRILL_MAX_S,
  HORNFISK_DRILL_MIN_S,
  HORNFISK_DURATION_SECONDS,
  HORNFISK_MAX_FISH,
  HORNFISK_MAX_GRAMS,
  HORNFISK_MIN_GRAMS,
  HORNFISK_STRIKE_MAX_S,
  HORNFISK_STRIKE_MIN_S,
  hornfiskScoreIsPlausible,
}

export const HORNFISK_WORLD = { w: 360, h: 320 } as const

/** Afstande er meter fra stranden. */
export const CAST_MIN_DISTANCE = 10
export const CAST_MAX_DISTANCE = 60
export const POWER_PER_SEC = 1
export const REEL_SPEED = 12
export const SHOAL_HALF_WIDTH = 8
export const SHOAL_MOVE_MIN_S = 6
export const SHOAL_MOVE_MAX_S = 10
export const BITE_RATE_IN_SHOAL = 1.5
export const BITE_RATE_OUTSIDE = 0.1

/** Linespændingen går fra 0 (slap) til 1 (sprængt). */
export const TENSION_START = 0.55
export const TENSION_BAND_MIN = 0.35
export const TENSION_BAND_MAX = 0.75
export const TENSION_RISE_PER_SEC = 0.9
export const TENSION_FALL_PER_SEC = 0.7
export const FISH_JERK_AMPLITUDE = 0.35
export const FISH_JERK_PERIOD_S = 1.1
/** Så længe må spændingen være uden for båndet, før fisken slipper. */
export const TENSION_GRACE_S = 0.6

const EPS = 1e-6

export type HornfiskStatus = 'ready' | 'playing' | 'over'
export type HornfiskPhase = 'cast' | 'reel' | 'bite' | 'drill'
export type CatchEventKind =
  'landed' | 'early' | 'late' | 'tight' | 'slack' | 'shore'

export interface CatchEvent {
  kind: CatchEventKind
  text: string
  grams: number
  ttl: number
}

export interface HornfiskState {
  status: HornfiskStatus
  timeLeft: number
  elapsedSeconds: number
  score: number
  fish: number
  phase: HornfiskPhase
  /** Sekunder i den nuværende fase. */
  phaseTime: number
  /** Er store-knappen holdt nede lige nu. */
  holding: boolean
  /** Kast: er knappen trykket ned i denne fase. */
  charging: boolean
  power: number
  powerDir: 1 | -1
  lure: number
  shoalCenter: number
  shoalTimer: number
  tension: number
  outOfBand: number
  drillDuration: number
  event: CatchEvent | null
}

export function createHornfiskState(): HornfiskState {
  return {
    status: 'ready',
    timeLeft: HORNFISK_DURATION_SECONDS,
    elapsedSeconds: 0,
    score: 0,
    fish: 0,
    phase: 'cast',
    phaseTime: 0,
    holding: false,
    charging: false,
    power: 0,
    powerDir: 1,
    lure: 0,
    shoalCenter: 35,
    shoalTimer: SHOAL_MOVE_MAX_S,
    tension: TENSION_START,
    outOfBand: 0,
    drillDuration: HORNFISK_DRILL_MIN_S,
    event: null,
  }
}

function pickShoal(rng: () => number): number {
  return (
    CAST_MIN_DISTANCE +
    SHOAL_HALF_WIDTH +
    rng() * (CAST_MAX_DISTANCE - CAST_MIN_DISTANCE - 2 * SHOAL_HALF_WIDTH)
  )
}

export function startHornfisk(rng: () => number = Math.random): HornfiskState {
  return {
    ...createHornfiskState(),
    status: 'playing',
    shoalCenter: pickShoal(rng),
    shoalTimer:
      SHOAL_MOVE_MIN_S + rng() * (SHOAL_MOVE_MAX_S - SHOAL_MOVE_MIN_S),
  }
}

export function inShoal(state: HornfiskState): boolean {
  return Math.abs(state.lure - state.shoalCenter) <= SHOAL_HALF_WIDTH
}

export function tensionInBand(tension: number): boolean {
  return tension >= TENSION_BAND_MIN && tension <= TENSION_BAND_MAX
}

/** Tid fra bid til tilslag, der stadig tæller. */
export function strikeWindowOpen(state: HornfiskState): boolean {
  return (
    state.phase === 'bite' &&
    state.phaseTime >= HORNFISK_STRIKE_MIN_S - EPS &&
    state.phaseTime <= HORNFISK_STRIKE_MAX_S + EPS
  )
}

function enterCast(
  state: HornfiskState,
  event: CatchEvent | null,
): HornfiskState {
  return {
    ...state,
    phase: 'cast',
    phaseTime: 0,
    // Et tryk, der allerede er holdt, tæller ikke som et nyt kast.
    charging: false,
    power: 0,
    powerDir: 1,
    lure: 0,
    tension: TENSION_START,
    outOfBand: 0,
    event: event ?? state.event,
  }
}

function lose(
  state: HornfiskState,
  kind: Exclude<CatchEventKind, 'landed'>,
): HornfiskState {
  const texts = {
    early: 'For tidligt! Fisken slap blinket.',
    late: 'For sent. Fisken slap.',
    tight: 'For stramt! Krogen røg ud af næbbet.',
    slack: 'For slapt. Fisken rystede sig fri.',
    shore: 'Intet bid. Kast igen.',
  } as const
  return enterCast(state, { kind, text: texts[kind], grams: 0, ttl: 2 })
}

/** Knappen trykkes ned. Et tryk i Bid-fasen er tilslaget. */
export function pressButton(
  state: HornfiskState,
  rng: () => number = Math.random,
): HornfiskState {
  if (state.status !== 'playing' || state.holding) return state
  const held = { ...state, holding: true }
  switch (state.phase) {
    case 'cast':
      return { ...held, charging: true, phaseTime: 0, power: 0, powerDir: 1 }
    case 'bite':
      if (strikeWindowOpen(state)) {
        const drillDuration =
          HORNFISK_DRILL_MIN_S +
          rng() * (HORNFISK_DRILL_MAX_S - HORNFISK_DRILL_MIN_S)
        return {
          ...held,
          phase: 'drill',
          phaseTime: 0,
          tension: TENSION_START,
          outOfBand: 0,
          drillDuration,
        }
      }
      return lose(held, 'early')
    default:
      return held
  }
}

/** Knappen slippes. Et kast, der har holdt sin mindste tid, flyver straks. */
export function releaseButton(state: HornfiskState): HornfiskState {
  if (state.status !== 'playing' || !state.holding) return state
  const released = { ...state, holding: false }
  if (
    released.phase === 'cast' &&
    released.charging &&
    released.phaseTime >= HORNFISK_CAST_MIN_S - EPS
  ) {
    return {
      ...released,
      phase: 'reel',
      phaseTime: 0,
      charging: false,
      lure: castDistance(released.power),
    }
  }
  return released
}

function castDistance(power: number): number {
  return CAST_MIN_DISTANCE + power * (CAST_MAX_DISTANCE - CAST_MIN_DISTANCE)
}

export function stepHornfisk(
  state: HornfiskState,
  dtSeconds: number,
  rng: () => number = Math.random,
): HornfiskState {
  if (state.status !== 'playing') return state

  const dt = Math.min(Math.max(dtSeconds, 0), 0.1)
  const appliedDt = Math.min(dt, state.timeLeft)
  const rawLeft = state.timeLeft - appliedDt
  const timeLeft = rawLeft < EPS ? 0 : rawLeft
  const rawElapsed = Math.min(
    HORNFISK_DURATION_SECONDS,
    state.elapsedSeconds + appliedDt,
  )
  const elapsedSeconds =
    HORNFISK_DURATION_SECONDS - rawElapsed < EPS
      ? HORNFISK_DURATION_SECONDS
      : rawElapsed

  let next: HornfiskState = {
    ...state,
    timeLeft,
    elapsedSeconds,
    phaseTime: state.phaseTime + appliedDt,
  }

  if (next.event) {
    const ttl = next.event.ttl - appliedDt
    next = { ...next, event: ttl <= 0 ? null : { ...next.event, ttl } }
  }

  let shoalTimer = next.shoalTimer - appliedDt
  let shoalCenter = next.shoalCenter
  if (shoalTimer <= 0) {
    shoalCenter = pickShoal(rng)
    shoalTimer =
      SHOAL_MOVE_MIN_S + rng() * (SHOAL_MOVE_MAX_S - SHOAL_MOVE_MIN_S)
  }
  next = { ...next, shoalTimer, shoalCenter }

  switch (next.phase) {
    case 'cast': {
      if (next.charging) {
        let power = next.power + next.powerDir * POWER_PER_SEC * appliedDt
        let powerDir = next.powerDir
        if (power >= 1) {
          power = 2 - power
          powerDir = -1
        } else if (power <= 0) {
          power = -power
          powerDir = 1
        }
        next = { ...next, power, powerDir }
        // En kort tryk venter, til kastet har haft sin mindste tid.
        if (!next.holding && next.phaseTime >= HORNFISK_CAST_MIN_S - EPS) {
          next = {
            ...next,
            phase: 'reel',
            phaseTime: 0,
            charging: false,
            lure: castDistance(next.power),
          }
        }
      }
      break
    }
    case 'reel': {
      let lure = next.lure
      if (next.holding) lure = Math.max(0, lure - REEL_SPEED * appliedDt)
      next = { ...next, lure }
      if (lure <= 0) {
        next = lose(next, 'shore')
        break
      }
      if (next.phaseTime >= HORNFISK_BITE_MIN_S - EPS) {
        const rate = inShoal(next) ? BITE_RATE_IN_SHOAL : BITE_RATE_OUTSIDE
        if (rng() < rate * appliedDt || rate * appliedDt >= 1) {
          next = { ...next, phase: 'bite', phaseTime: 0, holding: false }
        }
      }
      break
    }
    case 'bite': {
      if (next.phaseTime > HORNFISK_STRIKE_MAX_S + EPS)
        next = lose(next, 'late')
      break
    }
    case 'drill': {
      const jerk =
        FISH_JERK_AMPLITUDE *
        Math.sin((2 * Math.PI * next.phaseTime) / FISH_JERK_PERIOD_S)
      const rate = next.holding ? TENSION_RISE_PER_SEC : -TENSION_FALL_PER_SEC
      const tension = Math.min(
        1.2,
        Math.max(-0.2, next.tension + (rate + jerk) * appliedDt),
      )
      const outOfBand = tensionInBand(tension) ? 0 : next.outOfBand + appliedDt
      next = { ...next, tension, outOfBand }
      if (outOfBand > TENSION_GRACE_S + EPS) {
        next = lose(next, tension > TENSION_BAND_MAX ? 'tight' : 'slack')
      } else if (next.phaseTime >= next.drillDuration - EPS) {
        const grams = Math.round(
          HORNFISK_MIN_GRAMS +
            rng() * (HORNFISK_MAX_GRAMS - HORNFISK_MIN_GRAMS),
        )
        next = enterCast(
          {
            ...next,
            fish: next.fish + 1,
            score: next.score + grams,
          },
          { kind: 'landed', text: `Landet: ${grams} g`, grams, ttl: 2 },
        )
      }
      break
    }
  }

  if (timeLeft <= 0) {
    return {
      ...next,
      status: 'over',
      timeLeft: 0,
      holding: false,
      charging: false,
    }
  }
  return next
}
