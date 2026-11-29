import { ConvexError } from 'convex/values'
import type { TokenBundle } from '@convex-dev/auth/react'
import { isPreviewDeployment } from '../pwa/previewInstall'

export const LOGIN_TIMEOUT_MS = 15_000
export const LOGIN_TIMEOUT_CODE = 'LOGIN_TIMEOUT'

export type PreviewAwareSignInResult =
  | { status: 'complete'; tokens: TokenBundle }
  | { status: 'error'; userError: { error: string; [key: string]: unknown } }

export type EmailPasswordSignInFn = (args: {
  email: string
  password: string
}) => Promise<PreviewAwareSignInResult>

export type PreviewMemberSignInFn = (args: {
  email: string
  password: string
}) => Promise<PreviewAwareSignInResult>

export type SetSessionFn = (tokens: {
  accessToken: string
  userId: string
  refreshToken?: string
  refreshTokenExpiresAt?: number
}) => Promise<void>

/**
 * Logger ind med `auth:signInWithEmailPassword` først, og falder på PR-previews
 * tilbage til `auth:signInWithPreviewMember`, når lokalt login ikke lykkes
 * (fx fordi medlemmet kun findes i produktion). Gemmer aldrig adgangskoden.
 */
export async function signInWithPreviewFallback({
  signInWithPassword,
  signInWithPreviewMember,
  setSession,
  email,
  password,
  isPreview = isPreviewDeployment(),
  timeoutMs = LOGIN_TIMEOUT_MS,
}: {
  signInWithPassword: EmailPasswordSignInFn
  signInWithPreviewMember: PreviewMemberSignInFn
  setSession: SetSessionFn
  email: string
  password: string
  isPreview?: boolean
  timeoutMs?: number
}): Promise<{ result: PreviewAwareSignInResult; usedPreviewMember: boolean }> {
  let timedOut = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const attempt = (async () => {
    let passwordResult: PreviewAwareSignInResult
    try {
      passwordResult = await signInWithPassword({ email, password })
    } catch (passwordError) {
      if (timedOut) throw new ConvexError(LOGIN_TIMEOUT_CODE)
      if (!isPreview) throw passwordError
      const previewResult = await signInWithPreviewMember({ email, password })
      if (timedOut) throw new ConvexError(LOGIN_TIMEOUT_CODE)
      if (previewResult.status === 'complete') {
        await setSession(previewResult.tokens)
      }
      return { result: previewResult, usedPreviewMember: true }
    }

    if (timedOut) throw new ConvexError(LOGIN_TIMEOUT_CODE)

    if (passwordResult.status === 'complete') {
      await setSession(passwordResult.tokens)
      return { result: passwordResult, usedPreviewMember: false }
    }

    if (isPreview) {
      const previewResult = await signInWithPreviewMember({ email, password })
      if (timedOut) throw new ConvexError(LOGIN_TIMEOUT_CODE)
      if (previewResult.status === 'complete') {
        await setSession(previewResult.tokens)
      }
      return { result: previewResult, usedPreviewMember: true }
    }

    return { result: passwordResult, usedPreviewMember: false }
  })()

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    return await attempt
  }

  // Undgå ufanget promise-afvisning hvis et hængt netværkskald fejler efter timeout.
  attempt.catch(() => {})

  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true
      reject(new ConvexError(LOGIN_TIMEOUT_CODE))
    }, timeoutMs)
  })

  try {
    return await Promise.race([attempt, timeoutPromise])
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}
