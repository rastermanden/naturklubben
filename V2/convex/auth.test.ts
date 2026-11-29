import { AuthClient, type TokenStorage } from '@convex-dev/auth/browser'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { api, components, internal } from './_generated/api'
import { ACCESS_TOKEN_TTL_SECONDS } from './authTtl'
import { isBcryptHash, verifyPassword } from './passwordCrypto'
import { writeImportedPassword } from './passwords'
import {
  createTestConvex,
  sentTestEmails,
  sessionIdentity,
  testEnv,
} from '../test/convexTestAuth'

// 6-char legacy Lucia v3 Scrypt (`salt:hex`) hash for "abc123"
const LUCIA_SCRYPT_LEGACY_6 =
  '0123456789abcdef0123456789abcdef:e600f3cf717c7ca27878d0e84eaaf126483cacfeef231dd7416855c1e36bfa28983f429c74b170cbf95b454f2f8f7eecc8c1eb6e71eae6eac9b0d24edd5ea423'

// Supabase bcrypt hash for "abc"
const BCRYPT_ABC =
  '$2a$06$If6bvum7DFjUnE9p2uDeDu0YHzrHM6tf.iqN8.yx.jNN1ILEf7h0i'

function decodeJwtPayload(token: string): Record<string, unknown> {
  const [, payload] = token.split('.')
  const normalized = payload.replace(/-/g, '+').replace(/_/g, '/')
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4)
  return JSON.parse(atob(padded)) as Record<string, unknown>
}

function mountSharedTabStorage(): {
  storage: TokenStorage
  cleanup: () => void
} {
  const storage = window.localStorage
  storage.clear()
  const origGet = Storage.prototype.getItem
  const origSet = Storage.prototype.setItem
  const origRemove = Storage.prototype.removeItem

  Storage.prototype.setItem = function (
    this: Storage,
    key: string,
    value: string,
  ) {
    const oldValue = origGet.call(this, key)
    origSet.call(this, key, value)
    if (this === storage) {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          oldValue,
          newValue: value,
          storageArea: storage,
        }),
      )
    }
  }

  Storage.prototype.removeItem = function (this: Storage, key: string) {
    const oldValue = origGet.call(this, key)
    origRemove.call(this, key)
    if (this === storage) {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key,
          oldValue,
          newValue: null,
          storageArea: storage,
        }),
      )
    }
  }

  return {
    storage,
    cleanup: () => {
      Storage.prototype.setItem = origSet
      Storage.prototype.removeItem = origRemove
      storage.clear()
    },
  }
}

function extractCode(text: string | undefined): string {
  const match = /\?code=([^\s&]+)/.exec(text ?? '')
  if (!match?.[1]) throw new Error(`Missing code in email text: ${text}`)
  return decodeURIComponent(match[1])
}

describe('auth 2.x og v1-kompatibilitet', () => {
  const nodeEnv = testEnv()
  const prevResendKey = nodeEnv.RESEND_API_KEY
  const prevSiteUrl = nodeEnv.SITE_URL
  const prevPreviewSeed = nodeEnv.PREVIEW_SEED

  beforeEach(() => {
    nodeEnv.RESEND_API_KEY = 're_test_key'
    nodeEnv.SITE_URL = 'https://naturklubben.dk'
    delete nodeEnv.PREVIEW_SEED
  })

  afterEach(() => {
    if (prevResendKey === undefined) delete nodeEnv.RESEND_API_KEY
    else nodeEnv.RESEND_API_KEY = prevResendKey
    if (prevSiteUrl === undefined) delete nodeEnv.SITE_URL
    else nodeEnv.SITE_URL = prevSiteUrl
    if (prevPreviewSeed === undefined) delete nodeEnv.PREVIEW_SEED
    else nodeEnv.PREVIEW_SEED = prevPreviewSeed
  })

  it('opretter ny bruger med 10-tegns adgangskode, dansk mail og logger ind', async () => {
    const t = createTestConvex()
    await t.run(async (ctx) => {
      await ctx.db.insert('allowedEmails', {
        email: 'ny@example.com',
        isAdmin: false,
      })
    })

    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const shortAttempt = await client.mutation(
      api.auth.signUpWithEmailPassword,
      {
        email: 'ny@example.com',
        password: 'kun9tegn!',
        fullName: 'Nyt Medlem',
      },
    )
    expect(shortAttempt).toEqual({
      success: false,
      userError: { error: 'PASSWORD_TOO_SHORT', minimumLength: 10 },
    })

    const signUp = await client.mutation(api.auth.signUpWithEmailPassword, {
      email: 'Ny@Example.com',
      password: 'sikker-adgangskode-10',
      fullName: 'Nyt Medlem',
    })
    expect(signUp.success).toBe(true)
    if (!signUp.success) throw new Error('expected signUp success')

    const mails = await sentTestEmails(t)
    expect(mails).toHaveLength(1)
    expect(mails[0]?.subject).toContain('Bekræft')
    expect(mails[0]?.text).toContain('https://naturklubben.dk/velkommen?code=')

    const emailCode = extractCode(mails[0]?.text)
    const completed = await client.mutation(
      api.auth.completeSignUpWithEmailPassword,
      {
        emailCode,
        browserSecret: signUp.browserSecret,
      },
    )
    expect(completed.status).toBe('complete')
    if (completed.status !== 'complete') throw new Error('expected complete')

    const asMember = client.withIdentity(sessionIdentity(completed.tokens))
    expect(await asMember.query(api.auth.isAuthenticated, {})).toBe(true)
    const profile = await asMember.mutation(api.members.claimProfile, {})
    expect(profile.fullName).toBe('Nyt Medlem')

    const signedIn = await client.mutation(api.auth.signInWithEmailPassword, {
      email: 'ny@example.com',
      password: 'sikker-adgangskode-10',
    })
    expect(signedIn.status).toBe('complete')
  })

  it('bevarer login for eksisterende v1 Lucia-Scrypt (<10 tegn) og Supabase bcrypt + rehash', async () => {
    const t = createTestConvex()
    await t.run(async (ctx) => {
      const scryptUserId = await ctx.db.insert('users', {
        email: 'gammel@example.com',
        name: 'Gammel Bruger',
        emailVerificationTime: 1000,
      })
      await ctx.db.insert('authAccounts', {
        userId: scryptUserId,
        provider: 'password',
        providerAccountId: 'gammel@example.com',
        secret: LUCIA_SCRYPT_LEGACY_6,
        emailVerified: 'gammel@example.com',
      })
      await writeImportedPassword(ctx, {
        email: 'supabase@example.com',
        bcryptHash: BCRYPT_ABC,
        name: 'Supabase Medlem',
      })
    })

    // Wrong password should fail
    const badLogin = await t.mutation(api.auth.signInWithEmailPassword, {
      email: 'gammel@example.com',
      password: 'forkert',
    })
    expect(badLogin.status).toBe('error')

    // Verify 6-char Scrypt hash signs in cleanly via signInWithEmailPassword (including NFKC normalization)
    expect(await verifyPassword('abc123', LUCIA_SCRYPT_LEGACY_6)).toBe(true)
    const legacyScryptLogin = await t.mutation(
      api.auth.signInWithEmailPassword,
      {
        email: 'gammel@example.com',
        password: 'abc123',
      },
    )
    expect(legacyScryptLogin.status).toBe('complete')
    if (legacyScryptLogin.status !== 'complete') {
      throw new Error('expected 6-char legacy Scrypt sign-in to complete')
    }
    const asLegacy = t.withIdentity(sessionIdentity(legacyScryptLogin.tokens))
    expect(await asLegacy.query(api.auth.isAuthenticated, {})).toBe(true)

    // Existing Supabase bcrypt user signs in cleanly and atomically rehashes
    const bcryptLogin = await t.mutation(api.auth.signInWithEmailPassword, {
      email: 'Supabase@Example.com',
      password: 'abc',
    })
    expect(bcryptLogin.status).toBe('complete')
    if (bcryptLogin.status !== 'complete') throw new Error('expected login')

    const secretAfter = await t.run(async (ctx) => {
      const account = await ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q
            .eq('provider', 'password')
            .eq('providerAccountId', 'supabase@example.com'),
        )
        .unique()
      return account?.secret ?? ''
    })
    expect(isBcryptHash(secretAfter)).toBe(false)
    expect(await verifyPassword('abc', secretAfter)).toBe(true)
  })

  it('lader eksisterende v1-bruger nulstille adgangskode og migrerer til v2-komponenter', async () => {
    const t = createTestConvex()
    await t.run(async (ctx) => {
      await writeImportedPassword(ctx, {
        email: 'nulstil@example.com',
        bcryptHash: BCRYPT_ABC,
      })
    })

    const start = await t.mutation(api.auth.startPasswordRecovery, {
      email: 'nulstil@example.com',
    })
    expect(start.success).toBe(true)
    if (!start.success || !('browserSecret' in start) || !start.browserSecret) {
      throw new Error('expected recovery browserSecret')
    }

    const mails = await sentTestEmails(t)
    expect(mails).toHaveLength(1)
    expect(mails[0]?.subject).toContain('Nulstil')
    expect(mails[0]?.text).toContain(
      'https://naturklubben.dk/ny-adgangskode?code=',
    )

    const emailCode = extractCode(mails[0]?.text)
    const peek = await t.query(api.auth.checkPasswordRecovery, {
      emailCode,
      browserSecret: start.browserSecret,
    })
    expect(peek).toEqual({ success: true })

    const completed = await t.mutation(api.auth.completePasswordRecovery, {
      emailCode,
      browserSecret: start.browserSecret,
      newPassword: 'ny-sikker-kode-2026',
    })
    expect(completed.status).toBe('complete')

    const loginNew = await t.mutation(api.auth.signInWithEmailPassword, {
      email: 'nulstil@example.com',
      password: 'ny-sikker-kode-2026',
    })
    expect(loginNew.status).toBe('complete')

    const loginOld = await t.mutation(api.auth.signInWithEmailPassword, {
      email: 'nulstil@example.com',
      password: 'abc',
    })
    expect(loginOld.status).toBe('error')

    const remainingLegacy = await t.run((ctx) =>
      ctx.db
        .query('authAccounts')
        .withIndex('providerAndAccountId', (q) =>
          q
            .eq('provider', 'password')
            .eq('providerAccountId', 'nulstil@example.com'),
        )
        .collect(),
    )
    expect(remainingLegacy).toHaveLength(0)
  })

  it('understøtter auth:changePassword for legacy-brugere (6 og >=10 tegn) samt preview-member uden authPassword', async () => {
    const t = createTestConvex()
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const { shortUserId, longUserId, previewOnlyUserId } = await t.run(
      async (ctx) => {
        const shortId = await ctx.db.insert('users', {
          email: 'kort@example.com',
          emailVerificationTime: 1000,
        })
        await ctx.db.insert('authAccounts', {
          userId: shortId,
          provider: 'password',
          providerAccountId: 'kort@example.com',
          secret: LUCIA_SCRYPT_LEGACY_6,
          emailVerified: 'kort@example.com',
        })

        const longSecret = await verifyPassword(
          'lang-kode-1234',
          LUCIA_SCRYPT_LEGACY_6,
        )
        void longSecret
        const { hashPassword } = await import('./passwordCrypto')
        const longHash = await hashPassword('lang-gammel-kode-1234')
        const longId = await ctx.db.insert('users', {
          email: 'lang@example.com',
          emailVerificationTime: 1000,
        })
        await ctx.db.insert('authAccounts', {
          userId: longId,
          provider: 'password',
          providerAccountId: 'lang@example.com',
          secret: longHash,
          emailVerified: 'lang@example.com',
        })

        const previewId = await ctx.db.insert('users', {
          email: 'previewonly@example.com',
          emailVerificationTime: 1000,
        })
        await ctx.db.insert('authAccounts', {
          userId: previewId,
          provider: 'preview-member',
          providerAccountId: 'previewonly@example.com',
          emailVerified: 'previewonly@example.com',
        })

        return {
          shortUserId: shortId,
          longUserId: longId,
          previewOnlyUserId: previewId,
        }
      },
    )

    // Preview-member uden authPassword må ikke crashe med "No password stored"
    const asPreviewOnly = await client.mutation(api.auth.changePassword, {
      currentPassword: 'noget-over-8-tegn',
      newPassword: 'ny-lang-kode-1234',
    })
    expect(asPreviewOnly).toEqual({
      success: false,
      userError: { error: 'NOT_LOGGED_IN' },
    })

    const { withAuthUser } = await import('../test/convexTestAuth')
    const previewSession = await withAuthUser(t, previewOnlyUserId)
    const previewChange = await previewSession.mutation(
      api.auth.changePassword,
      {
        currentPassword: 'noget-over-8-tegn',
        newPassword: 'ny-lang-kode-1234',
      },
    )
    expect(previewChange).toEqual({
      success: false,
      userError: { error: 'INVALID_CREDENTIALS' },
    })

    // Legacy 6-tegns bruger ændrer adgangskode
    const shortSession = await withAuthUser(t, shortUserId)
    const wrongShort = await shortSession.mutation(api.auth.changePassword, {
      currentPassword: 'forkert',
      newPassword: 'ny-sikker-6-til-10',
    })
    expect(wrongShort).toEqual({
      success: false,
      userError: { error: 'INVALID_CREDENTIALS' },
    })

    const okShort = await shortSession.mutation(api.auth.changePassword, {
      currentPassword: 'abc123',
      newPassword: 'ny-sikker-6-til-10',
    })
    expect(okShort).toEqual({ success: true })

    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'kort@example.com',
          password: 'abc123',
        })
      ).status,
    ).toBe('error')
    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'kort@example.com',
          password: 'ny-sikker-6-til-10',
        })
      ).status,
    ).toBe('complete')

    // Legacy >=8-tegns bruger må ikke crashe på verifyPassword
    const longSession = await withAuthUser(t, longUserId)
    const okLong = await longSession.mutation(api.auth.changePassword, {
      currentPassword: 'lang-gammel-kode-1234',
      newPassword: 'ny-lang-sikker-kode',
    })
    expect(okLong).toEqual({ success: true })

    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'lang@example.com',
          password: 'lang-gammel-kode-1234',
        })
      ).status,
    ).toBe('error')
    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'lang@example.com',
          password: 'ny-lang-sikker-kode',
        })
      ).status,
    ).toBe('complete')
  })

  it('returnerer EMAIL_NOT_FOUND fra startPasswordRecovery når mailen ikke sendes (skip/deny)', async () => {
    nodeEnv.PREVIEW_SEED = '1'
    const t = createTestConvex()
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const missing = await client.mutation(api.auth.startPasswordRecovery, {
      email: 'ukendt@example.com',
    })
    expect(missing).toEqual({
      success: false,
      userError: { error: 'EMAIL_NOT_FOUND' },
    })
  })

  it('bevarer nulstillingslink og gammel 6-tegns kode ved PASSWORD_TOO_COMMON for både 2.x- og legacy-brugere', async () => {
    const t = createTestConvex()
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    // 1) Opret en 2.x-bruger
    await t.run(async (ctx) => {
      await ctx.db.insert('allowedEmails', {
        email: 'v2reset@example.com',
        isAdmin: false,
      })
    })
    const signUp = await client.mutation(api.auth.signUpWithEmailPassword, {
      email: 'v2reset@example.com',
      password: 'sikker-adgangskode-v2',
    })
    if (!signUp.success) throw new Error('expected signup')
    let mails = await sentTestEmails(t)
    const v2Complete = await client.mutation(
      api.auth.completeSignUpWithEmailPassword,
      {
        emailCode: extractCode(mails[0]?.text),
        browserSecret: signUp.browserSecret,
      },
    )
    expect(v2Complete.status).toBe('complete')

    const v2Start = await client.mutation(api.auth.startPasswordRecovery, {
      email: 'v2reset@example.com',
    })
    if (!v2Start.success) throw new Error('expected recovery start')
    mails = await sentTestEmails(t)
    const v2ResetCode = extractCode(mails[mails.length - 1]?.text)

    const v2TooCommon = await client.mutation(
      api.auth.completePasswordRecovery,
      {
        emailCode: v2ResetCode,
        browserSecret: v2Start.browserSecret,
        newPassword: 'password123',
      },
    )
    expect(v2TooCommon).toEqual({
      status: 'error',
      userError: { error: 'PASSWORD_TOO_COMMON' },
    })
    // Linket skal fortsat være gyldigt, så brugeren kan vælge en stærkere kode.
    expect(
      await client.query(api.auth.checkPasswordRecovery, {
        emailCode: v2ResetCode,
        browserSecret: v2Start.browserSecret,
      }),
    ).toEqual({ success: true })

    const v2Recovered = await client.mutation(
      api.auth.completePasswordRecovery,
      {
        emailCode: v2ResetCode,
        browserSecret: v2Start.browserSecret,
        newPassword: 'ny-stærk-v2-adgangskode',
      },
    )
    expect(v2Recovered.status).toBe('complete')

    // 2) Legacy 6-tegns bruger
    await t.run(async (ctx) => {
      const legacyId = await ctx.db.insert('users', {
        email: 'legacycommon@example.com',
        emailVerificationTime: 1000,
      })
      await ctx.db.insert('authAccounts', {
        userId: legacyId,
        provider: 'password',
        providerAccountId: 'legacycommon@example.com',
        secret: LUCIA_SCRYPT_LEGACY_6,
        emailVerified: 'legacycommon@example.com',
      })
    })

    const legacyStart = await client.mutation(api.auth.startPasswordRecovery, {
      email: 'legacycommon@example.com',
    })
    if (!legacyStart.success) throw new Error('expected legacy recovery start')
    mails = await sentTestEmails(t)
    const legacyCode = extractCode(mails[mails.length - 1]?.text)

    const legacyTooCommon = await client.mutation(
      api.auth.completePasswordRecovery,
      {
        emailCode: legacyCode,
        browserSecret: legacyStart.browserSecret,
        newPassword: 'password123',
      },
    )
    expect(legacyTooCommon).toEqual({
      status: 'error',
      userError: { error: 'PASSWORD_TOO_COMMON' },
    })
    expect(
      await client.query(api.auth.checkPasswordRecovery, {
        emailCode: legacyCode,
        browserSecret: legacyStart.browserSecret,
      }),
    ).toEqual({ success: true })

    // Gammel 6-tegns kode virker stadig efter afvist nulstilling
    const stillWorksOld = await client.mutation(
      api.auth.signInWithEmailPassword,
      {
        email: 'legacycommon@example.com',
        password: 'abc123',
      },
    )
    expect(stillWorksOld.status).toBe('complete')

    // Stærk kode på samme link fuldfører migreringen
    const legacyRecovered = await client.mutation(
      api.auth.completePasswordRecovery,
      {
        emailCode: legacyCode,
        browserSecret: legacyStart.browserSecret,
        newPassword: 'ny-stærk-legacy-adgangskode',
      },
    )
    expect(legacyRecovered.status).toBe('complete')
  })

  it('håndterer half-migreret tilstand (verifiedEmails uden authPassword) i login og changePassword', async () => {
    const t = createTestConvex()
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const { halfLegacyId, halfPreviewId } = await t.run(async (ctx) => {
      const legacyId = await ctx.db.insert('users', {
        email: 'halflegacy@example.com',
        emailVerificationTime: 1000,
      })
      await ctx.db.insert('authAccounts', {
        userId: legacyId,
        provider: 'password',
        providerAccountId: 'halflegacy@example.com',
        secret: LUCIA_SCRYPT_LEGACY_6,
        emailVerified: 'halflegacy@example.com',
      })

      const previewId = await ctx.db.insert('users', {
        email: 'halfpreview@example.com',
        emailVerificationTime: 1000,
      })
      await ctx.db.insert('authAccounts', {
        userId: previewId,
        provider: 'preview-member',
        providerAccountId: 'halfpreview@example.com',
        emailVerified: 'halfpreview@example.com',
      })
      return { halfLegacyId: legacyId, halfPreviewId: previewId }
    })

    // Indsæt ægte verifiedEmails-rækker i authEmail uden authPassword-rækker
    for (const [email, userId] of [
      ['halflegacy@example.com', halfLegacyId],
      ['halfpreview@example.com', halfPreviewId],
    ] as const) {
      const senderHandle = await t.run(async () => 'unused')
      void senderHandle
      const started = await client.mutation(
        components.authEmail.challenge.custom.start,
        {
          email,
          purpose: 'test/half-migrate',
          expectedUserId: null,
          url: 'https://naturklubben.dk/ny-adgangskode',
          emailSender: {
            kind: 'resend',
            sendEmailHandle: await t.run(async () => {
              const { createFunctionHandle } = await import('convex/server')
              return await createFunctionHandle(
                internal.authEmailSender.sendEmail,
              )
            }),
            apiKey: 're_test_key',
            from: 'Naturklubben <noreply@naturklubben.dk>',
            initialBackoffMs: 30_000,
            retryAttempts: 1,
          },
          subject: 'Test',
          intro: 'Test',
        },
      )
      if (!started.success) throw new Error('expected challenge start')
      const mails = await sentTestEmails(t)
      const code = extractCode(mails[mails.length - 1]?.text)
      const done = await client.mutation(
        components.authEmail.challenge.custom
          ._internal_dangerous_completeForNewUser,
        {
          emailCode: code,
          browserSecret: started.browserSecret,
          purpose: 'test/half-migrate',
          userId,
        },
      )
      expect(done.success).toBe(true)
    }

    // 1) Half-migreret 6-tegns legacy-bruger kan stadig logge ind med gammel kode
    const login6 = await client.mutation(api.auth.signInWithEmailPassword, {
      email: 'halflegacy@example.com',
      password: 'abc123',
    })
    expect(login6.status).toBe('complete')

    // 2) Preview-only bruger MED verifiedEmails og UDEN authPassword rammer catch-stien uden crash
    const { withAuthUser } = await import('../test/convexTestAuth')
    const previewSession = await withAuthUser(t, halfPreviewId)
    const previewChange = await previewSession.mutation(
      api.auth.changePassword,
      {
        currentPassword: 'noget-over-8-tegn',
        newPassword: 'ny-stærk-kode-1234',
      },
    )
    expect(previewChange).toEqual({
      success: false,
      userError: { error: 'INVALID_CREDENTIALS' },
    })

    // 3) Half-migreret legacy-bruger kan skifte kode via changePassword og opgraderes til 2.x
    const legacySession = await withAuthUser(t, halfLegacyId)
    const changed = await legacySession.mutation(api.auth.changePassword, {
      currentPassword: 'abc123',
      newPassword: 'ny-opgraderet-kode-123',
    })
    expect(changed).toEqual({ success: true })

    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'halflegacy@example.com',
          password: 'abc123',
        })
      ).status,
    ).toBe('error')
    expect(
      (
        await client.mutation(api.auth.signInWithEmailPassword, {
          email: 'halflegacy@example.com',
          password: 'ny-opgraderet-kode-123',
        })
      ).status,
    ).toBe('complete')
  })

  it('migrerer v1-konti idempotent via migrateV1AuthToV2 og håndhæver preview allowlist', async () => {
    nodeEnv.PREVIEW_SEED = '1'
    const t = createTestConvex()
    await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {})
      await ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: 'Legacy@Example.com',
        secret: LUCIA_SCRYPT_LEGACY_6,
        emailVerified: 'legacy@example.com',
      })
    })

    const blockedFailure = await t
      .mutation(api.auth.signUpWithEmailPassword, {
        email: 'uvedkommende@example.com',
        password: 'sikker-adgangskode-10',
      })
      .then(
        () => null,
        (error: unknown) => error,
      )
    expect(blockedFailure).toBeInstanceOf(ConvexError)
    expect((blockedFailure as ConvexError<string>).data).toBe(
      'EMAIL_NOT_ALLOWED',
    )

    const migrated = await t.mutation(internal.passwords.migrateV1AuthToV2, {
      confirm: 'MIGRATE_V1_AUTH_TO_V2',
    })
    expect(migrated.usersEnsured).toBe(1)
    const user = await t.run(async (ctx) => ctx.db.query('users').first())
    expect(user?.email).toBe('legacy@example.com')
    expect(user?.emailVerificationTime).toBeDefined()
  })

  it('udsteder 60 minutters access-tokens på alle flows og understøtter øjeblikkelig session-tilbagekaldelse', async () => {
    expect(ACCESS_TOKEN_TTL_SECONDS).toBe(3600)
    const minRefreshExpiry = Date.now() + 29 * 24 * 60 * 60 * 1000

    const t = createTestConvex()
    await t.run(async (ctx) => {
      await ctx.db.insert('allowedEmails', {
        email: 'ttl@example.com',
        isAdmin: false,
      })
      const legacyId = await ctx.db.insert('users', {
        email: 'legacyttl@example.com',
        emailVerificationTime: 1000,
      })
      await ctx.db.insert('authAccounts', {
        userId: legacyId,
        provider: 'password',
        providerAccountId: 'legacyttl@example.com',
        secret: LUCIA_SCRYPT_LEGACY_6,
        emailVerified: 'legacyttl@example.com',
      })
    })
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const signUp = await client.mutation(api.auth.signUpWithEmailPassword, {
      email: 'ttl@example.com',
      password: 'sikker-adgangskode-10',
    })
    if (!signUp.success) throw new Error('expected signUp success')
    let mails = await sentTestEmails(t)
    const signUpComplete = await client.mutation(
      api.auth.completeSignUpWithEmailPassword,
      {
        emailCode: extractCode(mails[0]?.text),
        browserSecret: signUp.browserSecret,
      },
    )
    if (signUpComplete.status !== 'complete') {
      throw new Error('expected completeSignUpWithEmailPassword complete')
    }
    const signUpPayload = decodeJwtPayload(signUpComplete.tokens.accessToken)
    expect(Number(signUpPayload.exp) - Number(signUpPayload.iat)).toBe(3600)
    expect(signUpComplete.tokens.refreshTokenExpiresAt).toBeGreaterThanOrEqual(
      minRefreshExpiry,
    )

    const signIn = await client.mutation(api.auth.signInWithEmailPassword, {
      email: 'ttl@example.com',
      password: 'sikker-adgangskode-10',
    })
    if (signIn.status !== 'complete') throw new Error('expected signIn')
    const signInPayload = decodeJwtPayload(signIn.tokens.accessToken)
    expect(Number(signInPayload.exp) - Number(signInPayload.iat)).toBe(3600)
    expect(signIn.tokens.refreshTokenExpiresAt).toBeGreaterThanOrEqual(
      minRefreshExpiry,
    )

    const legacySignIn = await client.mutation(
      api.auth.signInWithEmailPassword,
      {
        email: 'legacyttl@example.com',
        password: 'abc123',
      },
    )
    if (legacySignIn.status !== 'complete') {
      throw new Error('expected legacySignIn')
    }
    const legacyPayload = decodeJwtPayload(legacySignIn.tokens.accessToken)
    expect(Number(legacyPayload.exp) - Number(legacyPayload.iat)).toBe(3600)
    expect(legacySignIn.tokens.refreshTokenExpiresAt).toBeGreaterThanOrEqual(
      minRefreshExpiry,
    )

    const refreshed = await client.mutation(api.auth.refreshSession, {
      refreshToken: signIn.tokens.refreshToken,
    })
    expect(refreshed.kind).toBe('rotated')
    if (refreshed.kind !== 'rotated') throw new Error('expected rotated')
    const refreshedPayload = decodeJwtPayload(refreshed.tokens.accessToken)
    expect(Number(refreshedPayload.exp) - Number(refreshedPayload.iat)).toBe(
      3600,
    )
    expect(refreshed.tokens.refreshTokenExpiresAt).toBeGreaterThanOrEqual(
      minRefreshExpiry,
    )

    // Log ud slår igennem med det samme via sessionsopslag, selv om JWT'en lever 60 min.
    const asMember = client.withIdentity(sessionIdentity(refreshed.tokens))
    expect(await asMember.query(api.auth.isAuthenticated, {})).toBe(true)
    await client.mutation(api.auth.signOut, {
      refreshToken: refreshed.tokens.refreshToken,
    })
    expect(await asMember.query(api.auth.isAuthenticated, {})).toBe(false)

    // Nulstilling af adgangskode bruger også 60 minutters access-token-TTL.
    const recoveryStart = await client.mutation(
      api.auth.startPasswordRecovery,
      { email: 'ttl@example.com' },
    )
    if (!recoveryStart.success) throw new Error('expected recovery start')
    mails = await sentTestEmails(t)
    const recoveryComplete = await client.mutation(
      api.auth.completePasswordRecovery,
      {
        emailCode: extractCode(mails[mails.length - 1]?.text),
        browserSecret: recoveryStart.browserSecret,
        newPassword: 'ny-sikker-adgangskode-10',
      },
    )
    if (recoveryComplete.status !== 'complete') {
      throw new Error('expected recovery complete')
    }
    const recoveryPayload = decodeJwtPayload(
      recoveryComplete.tokens.accessToken,
    )
    expect(Number(recoveryPayload.exp) - Number(recoveryPayload.iat)).toBe(3600)
    expect(
      recoveryComplete.tokens.refreshTokenExpiresAt,
    ).toBeGreaterThanOrEqual(minRefreshExpiry)
  })

  it('holder to faner på delt storage logget ind over flere refresh-cyklusser og beskytter søstersession mod spent token', async () => {
    const t = createTestConvex()
    await t.run(async (ctx) => {
      await ctx.db.insert('allowedEmails', {
        email: 'faner@example.com',
        isAdmin: false,
      })
    })
    const client = t.withRequestMetadata({ ip: '127.0.0.1' })

    const signUp = await client.mutation(api.auth.signUpWithEmailPassword, {
      email: 'faner@example.com',
      password: 'sikker-adgangskode-10',
    })
    if (!signUp.success) throw new Error('expected signUp')
    const mails = await sentTestEmails(t)
    const firstSession = await client.mutation(
      api.auth.completeSignUpWithEmailPassword,
      {
        emailCode: extractCode(mails[0]?.text),
        browserSecret: signUp.browserSecret,
      },
    )
    if (firstSession.status !== 'complete') {
      throw new Error('expected complete')
    }

    // Opret også en uafhængig søstersession (fx en anden enhed) for at bevise,
    // at genbrugsdetektering på én session ikke nedlægger andre sessioner.
    const siblingSignIn = await client.mutation(
      api.auth.signInWithEmailPassword,
      {
        email: 'faner@example.com',
        password: 'sikker-adgangskode-10',
      },
    )
    if (siblingSignIn.status !== 'complete') {
      throw new Error('expected sibling sign-in')
    }

    // Fane 1 og fane 2 deler browser-storage og holder sig synkroniseret over flere cyklusser.
    const { storage: sharedStorage, cleanup: cleanupStorage } =
      mountSharedTabStorage()
    const makeTab = () =>
      new AuthClient({
        mode: 'spa',
        storage: sharedStorage,
        storageNamespace: 'https://test.convex.cloud',
        authApi: {
          refreshSession: (refreshToken) =>
            client.mutation(api.auth.refreshSession, { refreshToken }),
          signOut: async (refreshToken) => {
            await client.mutation(api.auth.signOut, { refreshToken })
          },
        },
      })

    const tab1 = makeTab()
    const tab2 = makeTab()
    await tab1.init()
    await tab2.init()
    await tab1.setSession(firstSession.tokens)

    let latestTabAccessToken: string | null = null
    try {
      expect(tab1.getSnapshot().isAuthenticated).toBe(true)
      expect(tab2.getSnapshot().isAuthenticated).toBe(true)

      const tok1 = await tab1.fetchAccessToken({ forceRefreshToken: true })
      const tok2 = await tab2.fetchAccessToken({ forceRefreshToken: true })
      const [concurrentA, concurrentB] = await Promise.all([
        tab1.fetchAccessToken({ forceRefreshToken: true }),
        tab2.fetchAccessToken({ forceRefreshToken: true }),
      ])
      expect(concurrentA).toBe(concurrentB)
      const tok3 = await tab2.fetchAccessToken({ forceRefreshToken: true })

      for (const tok of [tok1, tok2, concurrentA, concurrentB, tok3]) {
        expect(tok).toBeTypeOf('string')
        const payload = decodeJwtPayload(tok!)
        expect(Number(payload.exp) - Number(payload.iat)).toBe(
          ACCESS_TOKEN_TTL_SECONDS,
        )
      }
      latestTabAccessToken = tok3

      expect(tab1.getSnapshot().isAuthenticated).toBe(true)
      expect(tab2.getSnapshot().isAuthenticated).toBe(true)
      expect(
        await client
          .withIdentity(sessionIdentity({ accessToken: tok3! }))
          .query(api.auth.isAuthenticated, {}),
      ).toBe(true)
    } finally {
      tab1.dispose()
      tab2.dispose()
      cleanupStorage()
    }

    // Hvis et nu brugt (spent) refresh-token fra den første session sendes igen,
    // tilbagekaldes kun den session via 2.x-genbrugsdetektering...
    const reuseResult = await client.mutation(api.auth.refreshSession, {
      refreshToken: firstSession.tokens.refreshToken,
    })
    expect(reuseResult).toEqual({ kind: 'noSession' })
    expect(
      await client
        .withIdentity(sessionIdentity({ accessToken: latestTabAccessToken! }))
        .query(api.auth.isAuthenticated, {}),
    ).toBe(false)

    // ...men søstersessionen er stadig aktiv og kan rotere normalt.
    const asSibling = client.withIdentity(sessionIdentity(siblingSignIn.tokens))
    expect(await asSibling.query(api.auth.isAuthenticated, {})).toBe(true)
    const siblingRefresh = await client.mutation(api.auth.refreshSession, {
      refreshToken: siblingSignIn.tokens.refreshToken,
    })
    expect(siblingRefresh.kind).toBe('rotated')
    if (siblingRefresh.kind !== 'rotated') {
      throw new Error('expected sibling refresh to succeed')
    }
    expect(
      await client
        .withIdentity(sessionIdentity(siblingRefresh.tokens))
        .query(api.auth.isAuthenticated, {}),
    ).toBe(true)
  })
})
