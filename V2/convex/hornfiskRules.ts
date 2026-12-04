/**
 * Regler og konstanter for Hornfisketur.
 *
 * Samme fil bruges af spillet i browseren og af `validateScore` på serveren,
 * så loftet over fisk og gram ikke kan glide fra motoren.
 */

export const HORNFISK_DURATION_SECONDS = 60

export const HORNFISK_MIN_GRAMS = 150
export const HORNFISK_MAX_GRAMS = 900

/** Tilslaget skal komme så længe efter bidet. Før eller efter slipper fisken. */
export const HORNFISK_STRIKE_MIN_S = 0.4
export const HORNFISK_STRIKE_MAX_S = 1.2

/** Drillen varer så længe, linen holdes i det grønne bånd. */
export const HORNFISK_DRILL_MIN_S = 2
export const HORNFISK_DRILL_MAX_S = 4

/** Korteste tid et kast holdes, og tidligste bid efter at spolingen er begyndt. */
export const HORNFISK_CAST_MIN_S = 0.3
export const HORNFISK_BITE_MIN_S = 0.5

/**
 * Den hurtigst mulige fisk: kast, bid, tilslag og drill, hver på sit minimum.
 * Motoren lader hverken bid, tilslag eller landing ske hurtigere, så
 * loftet nedenfor kan nås, men aldrig overskrides.
 */
export const HORNFISK_MIN_CYCLE_S =
  HORNFISK_CAST_MIN_S +
  HORNFISK_BITE_MIN_S +
  HORNFISK_STRIKE_MIN_S +
  HORNFISK_DRILL_MIN_S

/** Små afrundingsfejl i summen af sekunder må ikke koste en fisk. */
export const HORNFISK_MAX_FISH = Math.floor(
  (HORNFISK_DURATION_SECONDS + 1e-9) / HORNFISK_MIN_CYCLE_S,
)

/** Om et Hornfisketur-resultat kan være spillet på et minut. */
export function hornfiskScoreIsPlausible(
  score: number,
  lines: number,
  level: number,
  durationSeconds: number,
): boolean {
  if (
    !Number.isInteger(score) ||
    !Number.isInteger(lines) ||
    level !== 1 ||
    durationSeconds !== HORNFISK_DURATION_SECONDS
  ) {
    return false
  }
  if (lines < 0 || lines > HORNFISK_MAX_FISH) return false
  return (
    score >= lines * HORNFISK_MIN_GRAMS && score <= lines * HORNFISK_MAX_GRAMS
  )
}
