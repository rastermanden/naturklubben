/**
 * Fælles levetider for Convex Auth 2.x-sessioner.
 *
 * Access-tokens er sat til 60 minutter (3600 s, højeste tilladte værdi i
 * `@convex-dev/auth` 2.x / `ctx.auth.signJwt`). Det reducerer baggrunds-
 * rotationer markant i forhold til standarden på 60 sekunder, så faner og
 * PWA-vinduer, der vågner fra dvale, ikke ramler sammen om refresh-rotation
 * hvert 50. sekund.
 *
 * Sikkerheden bevares uden at svække 2.x-rotationen:
 * - `getAuthUserId` og `isAuthenticated` slår altid sessionens `sub` op i
 *   `sessions`-tabellen ved hvert kald, så log ud, kodeordsskift og
 *   genbrugsdetektering stadig slår igennem med det samme før tokenet udløber.
 * - Refresh-token-rotation og genbrugsdetektering (`spent` og `dropped`)
 *   forbliver aktive med uændret inaktivitetsgrænse og maks. sessionslevetid
 *   på 30 dage.
 */
export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60
export const SESSION_MAX_LIFETIME_SECONDS = 30 * 24 * 60 * 60
export const REFRESH_INACTIVITY_TIMEOUT_SECONDS = SESSION_MAX_LIFETIME_SECONDS

export const AUTH_TTL_CONFIG = {
  accessTokenTtlSeconds: ACCESS_TOKEN_TTL_SECONDS,
  refreshInactivityTimeoutSeconds: REFRESH_INACTIVITY_TIMEOUT_SECONDS,
  sessionMaxLifetimeSeconds: SESSION_MAX_LIFETIME_SECONDS,
} as const
