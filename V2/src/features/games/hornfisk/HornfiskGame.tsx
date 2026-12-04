import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { formatScore } from '../leaderboard'
import { usePersonalBest, usePlayerId, useSubmitScore } from '../useGameScores'
import { drawHornfisk } from './draw'
import {
  HORNFISK_DURATION_SECONDS,
  HORNFISK_WORLD,
  TENSION_BAND_MAX,
  TENSION_BAND_MIN,
  createHornfiskState,
  pressButton,
  releaseButton,
  startHornfisk,
  stepHornfisk,
  tensionInBand,
  type HornfiskPhase,
  type HornfiskState,
} from './engine'

const PHASE_LABELS: Record<HornfiskPhase, string> = {
  cast: 'Kast',
  reel: 'Spol',
  bite: 'Tilslag!',
  drill: 'Drill',
}

const PHASE_HINTS: Record<HornfiskPhase, string> = {
  cast: 'Hold nede og slip for at kaste',
  reel: 'Hold nede for at spole',
  bite: 'Tryk nu',
  drill: 'Hold og slip: linen i det grønne',
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]',
    ) !== null
  )
}

function isLinkTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('a') !== null
}

/**
 * Hornfisketur: kast, spol, giv tilslag ved bidet og drill fisken inden
 * minuttet er gået. Pointene er gram landet fisk.
 */
export function HornfiskGame() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [snapshot, setSnapshot] = useState<HornfiskState>(createHornfiskState)
  const stateRef = useRef(snapshot)
  const userId = usePlayerId()
  const personalBest = usePersonalBest('hornfisk')
  const submitScore = useSubmitScore('hornfisk')
  const submitted = useRef(false)
  const bestBefore = useRef(0)
  const [record, setRecord] = useState(false)
  const [round, setRound] = useState(0)
  const [submittedRound, setSubmittedRound] = useState<number | null>(null)
  const keyHeld = useRef(false)

  function syncSnapshot(next: HornfiskState) {
    const previous = stateRef.current
    stateRef.current = next
    if (
      previous.status !== next.status ||
      previous.score !== next.score ||
      previous.fish !== next.fish ||
      previous.phase !== next.phase ||
      previous.event?.text !== next.event?.text ||
      Math.ceil(previous.timeLeft) !== Math.ceil(next.timeLeft) ||
      Math.round(previous.tension * 20) !== Math.round(next.tension * 20)
    ) {
      setSnapshot(next)
    }
  }

  useEffect(() => {
    let frame = 0
    let lastTime = performance.now()
    const loop = (now: number) => {
      // Uret står stille, mens fanen er skjult; ellers springer første
      // billede efter fanen kommer tilbage over hele pausen.
      const dt = document.hidden ? 0 : (now - lastTime) / 1000
      lastTime = now
      const stepped = stepHornfisk(stateRef.current, dt)
      syncSnapshot(stepped)
      const canvas = canvasRef.current
      if (canvas) {
        const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
        const targetWidth = Math.round(HORNFISK_WORLD.w * dpr)
        const targetHeight = Math.round(HORNFISK_WORLD.h * dpr)
        if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
          canvas.width = targetWidth
          canvas.height = targetHeight
        }
        const ctx = canvas.getContext('2d')
        if (ctx) drawHornfisk(ctx, stepped, dpr, now)
      }
      frame = requestAnimationFrame(loop)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [])

  function press() {
    syncSnapshot(pressButton(stateRef.current))
  }

  function release() {
    syncSnapshot(releaseButton(stateRef.current))
  }

  useEffect(() => {
    function isActionKey(event: KeyboardEvent) {
      return (
        (event.key === ' ' || event.key === 'Enter') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      )
    }
    function onKeyDown(event: KeyboardEvent) {
      if (!isActionKey(event) || stateRef.current.status !== 'playing') return
      if (isTextInputTarget(event.target) || isLinkTarget(event.target)) return
      // Standardhandlingen stoppes, så et fokuseret knaptryk ikke også klikker.
      event.preventDefault()
      if (event.repeat || keyHeld.current) return
      keyHeld.current = true
      press()
    }
    function onKeyUp(event: KeyboardEvent) {
      if (!isActionKey(event) || !keyHeld.current) return
      event.preventDefault()
      keyHeld.current = false
      release()
    }
    function onBlur() {
      if (keyHeld.current) {
        keyHeld.current = false
        release()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    }
  }, [])

  function begin() {
    submitted.current = false
    keyHeld.current = false
    setRecord(false)
    setSubmittedRound(null)
    setRound((current) => current + 1)
    bestBefore.current = personalBest.data?.score ?? 0
    const next = startHornfisk()
    stateRef.current = next
    setSnapshot(next)
  }

  function saveResult(targetRound: number) {
    if (!userId || snapshot.score <= 0) return
    setSubmittedRound(targetRound)
    submitScore.mutate({
      score: snapshot.score,
      lines: snapshot.fish,
      level: 1,
      durationSeconds: HORNFISK_DURATION_SECONDS,
    })
  }

  // Resultatet gemmes af sig selv, når partiet er slut. `submitted` sikrer
  // ét kald, og mangler spilleren endnu, venter effekten på `userId`.
  useEffect(() => {
    if (snapshot.status !== 'over' || submitted.current) return
    if (snapshot.score <= 0) {
      submitted.current = true
      return
    }
    if (!userId) return
    submitted.current = true
    setRecord(snapshot.score > bestBefore.current)
    saveResult(round)
    // saveResult læser det parti, effekten allerede har set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, userId, round])

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    press()
  }

  function onPointerEnd() {
    release()
  }

  const playing = snapshot.status === 'playing'
  const secondsLeft = Math.max(0, Math.ceil(snapshot.timeLeft))
  const showSubmitStatus =
    snapshot.status === 'over' && snapshot.score > 0 && submittedRound === round

  const liveStatus =
    snapshot.status === 'over'
      ? `Tiden er gået. ${formatScore(snapshot.score)} gram og ${snapshot.fish} fisk.`
      : playing
        ? [
            snapshot.event?.text,
            snapshot.phase === 'bite' ? 'Bid!' : PHASE_HINTS[snapshot.phase],
          ]
            .filter(Boolean)
            .join(' ')
        : ''

  const tensionPct = Math.round(
    Math.min(1, Math.max(0, snapshot.tension)) * 100,
  )

  return (
    <div
      data-testid="hornfisk-container"
      className={`flex flex-col gap-1.5 select-none sm:gap-3 ${
        playing ? 'touch-none' : 'touch-manipulation'
      }`}
    >
      <div className="flex gap-2">
        <Tile label="Gram" value={formatScore(snapshot.score)} />
        <Tile label="Fisk" value={String(snapshot.fish)} />
        <Tile label="Tid" value={`${secondsLeft} s`} />
        <Tile
          label="Bedst"
          value={formatScore(personalBest.data?.score ?? 0)}
        />
      </div>

      <div className="relative overflow-hidden rounded-xl border border-line-soft bg-[#134e6f]">
        <canvas
          ref={canvasRef}
          width={HORNFISK_WORLD.w * 2}
          height={HORNFISK_WORLD.h * 2}
          className="block h-auto w-full touch-none select-none"
          aria-label="Stranden og vandet"
        />

        {snapshot.status !== 'playing' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#0f3550]/85 p-4 text-center text-white">
            <p className="text-lg font-semibold">
              {snapshot.status === 'over' ? 'Tiden er gået' : 'Hornfisketur'}
            </p>
            <p className="max-w-sm text-sm text-white/85">
              {snapshot.status === 'over'
                ? `Du landede ${snapshot.fish} fisk på ${formatScore(snapshot.score)} gram. Benene er grønne. Det skal de være.`
                : 'Hold knappen nede og slip for at kaste. Hold for at spole, og tryk, når det rykker i linen. Hold og slip derefter, så linen bliver i det grønne, til fisken er landet. Du har et minut.'}
            </p>
            {snapshot.status === 'over' && record && snapshot.score > 0 && (
              <p className="text-sm font-medium text-warn-ring">
                Ny personlig rekord!
              </p>
            )}
            {showSubmitStatus && submitScore.isPending && (
              <p className="text-sm text-white/80">Gemmer resultatet…</p>
            )}
            {showSubmitStatus && submitScore.isError && (
              <button
                type="button"
                onClick={() => saveResult(round)}
                className="min-h-11 rounded border border-white/60 px-4 py-2 text-sm"
              >
                Resultatet blev ikke gemt. Prøv igen
              </button>
            )}
            {showSubmitStatus && submitScore.isSuccess && (
              <p className="text-sm text-white/80">Resultatet er på listen.</p>
            )}
            <button
              type="button"
              onClick={begin}
              className="min-h-11 rounded-lg bg-accent px-5 py-2 font-medium text-on-accent"
            >
              {snapshot.status === 'over' ? 'Spil igen' : 'Start'}
            </button>
          </div>
        )}
      </div>

      <div
        data-testid="hornfisk-tension"
        className="relative h-6 touch-none overflow-hidden rounded-lg border border-line-soft bg-surface select-none"
        aria-hidden="true"
      >
        <div
          className="absolute inset-y-0 bg-surface-strong"
          style={{
            left: `${TENSION_BAND_MIN * 100}%`,
            width: `${(TENSION_BAND_MAX - TENSION_BAND_MIN) * 100}%`,
          }}
        />
        {playing && snapshot.phase === 'drill' && (
          <div
            className={`absolute inset-y-1 w-1.5 -translate-x-1/2 rounded ${
              tensionInBand(snapshot.tension) ? 'bg-accent' : 'bg-warn-ring'
            }`}
            style={{ left: `${tensionPct}%` }}
          />
        )}
        <span className="absolute inset-0 flex items-center justify-center text-xs text-ink-subtle">
          Linespænding
        </span>
      </div>

      <button
        type="button"
        disabled={!playing}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onLostPointerCapture={onPointerEnd}
        onClick={(event) => {
          // Mus og touch er allerede talt af pointer-hændelserne; kun et
          // virtuelt klik (skærmlæser) har ingen pointer og tæller her.
          if (event.detail !== 0 || keyHeld.current) return
          press()
          release()
        }}
        className={`flex h-16 touch-none flex-col items-center justify-center rounded-xl border px-3 select-none disabled:opacity-40 ${
          snapshot.phase === 'bite' && playing
            ? 'border-warn-ring bg-warn-ring text-ink-fixed'
            : 'border-accent bg-accent text-on-accent active:bg-accent-hover'
        }`}
      >
        <span className="text-lg font-semibold">
          {PHASE_LABELS[snapshot.phase]}
        </span>
        <span className="text-xs">{PHASE_HINTS[snapshot.phase]}</span>
      </button>

      <p className="text-sm text-ink-subtle">
        Hold knappen eller mellemrum nede for at kaste og spole. Giv tilslag 0,4
        til 1,2 sekunder efter bidet. Er du for tidlig eller for sent, slipper
        fisken.
      </p>

      <p role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </p>
    </div>
  )
}

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col rounded-lg border border-line-soft bg-surface px-2.5 py-1 sm:px-3 sm:py-2">
      <span className="text-xs text-ink-subtle">{label}</span>
      <span className="truncate text-base font-semibold text-ink-body tabular-nums sm:text-lg">
        {value}
      </span>
    </div>
  )
}
