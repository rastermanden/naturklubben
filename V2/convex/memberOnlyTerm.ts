/**
 * Ordlyd, der kun må nå et indlogget medlem.
 *
 * Gæster må ikke få den med i offentlige svar eller på offentlige sider.
 * Mønsteret er bevidst det samme som regressionstesten bruger.
 */
export function containsMemberOnlyTerm(
  value: string | null | undefined,
): boolean {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    /b[øo]sse\s*-?tennis/i.test(value)
  )
}

/** Sand, hvis et af felterne nævner udtrykket. Tomme felter tæller ikke. */
export function fieldsContainMemberOnlyTerm(
  fields: Array<string | null | undefined>,
): boolean {
  return fields.some((field) => containsMemberOnlyTerm(field))
}
