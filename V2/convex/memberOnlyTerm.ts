/**
 * Ordlyd, der kun må nå et indlogget medlem.
 *
 * Gæster må ikke få den med i offentlige svar, på offentlige sider eller i
 * den udgivne klient. `scripts/checkPublicBundle.mjs` bruger det samme
 * mønster mod `dist/`.
 *
 * Mellem ordene må der være mellemrum, tegnsætning, understreg eller en
 * bindestreg (også en tankestreg). "bøssen tennis" tæller med.
 */
export const MEMBER_ONLY_TERM =
  /b[øo]ssen?[\s\p{P}_\u00a0\u2010-\u2015]*tennis/iu

export function containsMemberOnlyTerm(
  value: string | null | undefined,
): boolean {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    MEMBER_ONLY_TERM.test(value)
  )
}

/** Sand, hvis et af felterne nævner udtrykket. Tomme felter tæller ikke. */
export function fieldsContainMemberOnlyTerm(
  fields: Array<string | null | undefined>,
): boolean {
  return fields.some((field) => containsMemberOnlyTerm(field))
}
