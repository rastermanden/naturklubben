import { v } from 'convex/values'
import { components, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ActionCtx, MutationCtx, QueryCtx } from './_generated/server'
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
} from './_generated/server'
import { hashPassword, verifyPassword } from './passwordCrypto'

/**
 * Testbruger til PR-preview.
 *
 * Køres kun fra `pr-preview-v2.yml` med `npx convex run previewSeed:ensure`
 * mod preview-deploymentet. Funktionen er intern, så klienten kan ikke kalde
 * den, og den nægter at køre, medmindre deploymentet selv er markeret som
 * preview (`PREVIEW_SEED=1`) og ikke er produktion.
 *
 * Adgangskoden læses fra deploymentets miljø, ikke fra argumenterne: `convex
 * run` skriver returværdien i loggen, og argumenter kan havne samme sted.
 * Returværdien er derfor kun tællere (`ok`, `sharedAccounts`, `sharedSkipped`).
 */

/** Produktions-deploymentet. Preview må aldrig seede her. */
export const PROD_DEPLOYMENT_SLUG = 'quaint-parakeet-652'

export const PREVIEW_MEMBER_NAME = 'Preview-tester'

/**
 * Adresser på previewets adgangsliste. Når `PREVIEW_SHARED_PASSWORD` er sat,
 * oprettes de som bekræftede konti med den adgangskode. Ellers lægges de kun
 * på listen. Der sendes ingen mail.
 */
export const PREVIEW_AGENTMAIL_ADDRESS = 'naturklubben-test@agentmail.to'

/**
 * Samme admin-rolle som i produktion.
 * `kaspermoller+test@gmail.com` er ikke administrator. Grok Bot er det.
 */
export const PREVIEW_GUEST_ALLOWLIST = [
  { email: 'kaspermoller@gmail.com', isAdmin: true, name: 'Kasper' },
  {
    email: 'kaspermoller+test@gmail.com',
    isAdmin: false,
    name: 'Kasper (test)',
  },
  { email: PREVIEW_AGENTMAIL_ADDRESS, isAdmin: true, name: 'Grok Bot' },
  { email: 'martin.martinjensen@gmail.com', isAdmin: true, name: 'Martin' },
  { email: 'troelsranum@gmail.com', isAdmin: true, name: 'Troels' },
  { email: 'mikkellinnet@gmail.com', isAdmin: true, name: 'Mikkel' },
  { email: 'uffeschjoedt@gmail.com', isAdmin: true, name: 'Uffe' },
] as const

export const PREVIEW_MARTIN_EMAIL = 'martin.martinjensen@gmail.com'

/**
 * Klubbens egne aktiviteter, som migrationerne i den nuværende app lægger ind.
 * Linket til bral.dk og BøsseTennisGolf-siden er data, ikke en hårdkodet knap.
 * Rækkefølgen er `sortOrder`, den samme som på naturklubben.dk.
 *
 * Ældre preview-builds lagde Skovtur og Fuglekiggeri ind foran. De er ikke
 * klubbens aktiviteter og fjernes, så siden viser det samme som den nuværende app.
 */
export const RETIRED_PREVIEW_ACTIVITIES = ['Skovtur', 'Fuglekiggeri'] as const
export const CLUB_ACTIVITIES = [
  {
    title: 'Design af Mønter',
    description:
      'Vi udvikler idéer og udtryk til klubbens egne mønter og finpudser design sammen.',
    icon: 'footprints',
    sortOrder: 1,
    linkUrl: 'https://bral.dk',
    linkLabel: 'Læs om valutaen på bral.dk',
  },
  {
    title: 'Udvikling af brænder til Aluminium',
    description:
      'Vi tester løsninger og materialer til en brænder, der kan bruges i arbejdet med aluminium.',
    icon: 'binoculars',
    sortOrder: 2,
    linkUrl: 'https://bral.dk',
    linkLabel: 'Læs om valutaen på bral.dk',
  },
  {
    title: 'Madkoordinering',
    description:
      'Vi planlægger indkøb, menuer og fordeling af madopgaver til fælles arrangementer.',
    icon: undefined,
    sortOrder: 3,
    linkUrl: undefined,
    linkLabel: undefined,
  },
  {
    title: 'BøsseTennisGolf',
    description:
      'Vi arrangerer BøsseTennisGolf med plads til både konkurrence, grin og skæve regler.',
    icon: 'footprints',
    sortOrder: 4,
    linkUrl: 'https://rastermanden.github.io/btg/',
    linkLabel: 'Se BøsseTennisGolf-siden',
  },
  {
    title: 'Hornfisk',
    description:
      'Vi mødes om hornfisketure, grej og gode historier fra kysten.',
    icon: 'binoculars',
    sortOrder: 5,
    linkUrl: undefined,
    linkLabel: undefined,
  },
] as const

export const PREVIEW_EVENT_TITLE = 'Preview-tur'

/**
 * Næste års novemberarrangement i Sverige, så previewet kan prøve madlisten.
 *
 * Datoen følger de to seneste ture i Loshult: EfterårsBral 2025 (21. til 23. nov.)
 * og Efterårsbral 2026 (20. til 22. nov.). 2027 er fredag 19. til søndag 21. nov.
 * Turen findes ikke i kalenderen endnu, så den lægges kun ind her.
 */
export const SWEDEN_NOVEMBER_EVENT_TITLE = 'Efterårsbral 2027'
export const SWEDEN_NOVEMBER_MAIN_DISH = 'Chili con carne'
const SWEDEN_NOVEMBER_START = Date.UTC(2027, 10, 19, 16, 0, 0)
const SWEDEN_NOVEMBER_END = Date.UTC(2027, 10, 21, 16, 0, 0)

/** Stabilt klient-id, så seedet ikke lægger den samme besked ind to gange. */
export const PREVIEW_CHAT_CLIENT_ID = 'preview-seed-chat'
export const PREVIEW_CHAT_TEXT = 'Hej fra previewet. Skoven er grøn i dag.'

export const PREVIEW_PHOTO_CAPTION = 'Et blad fra previewet'

export const PREVIEW_OBSERVATION_SPECIES = 'Rød ræv'

/** Et vundet prøveparti: træk 1, 40 træk, under kabalens loft. */
export const PREVIEW_KABALE_SCORE = 120

const DAY_MS = 24 * 60 * 60 * 1000
export const TWO_HOURS_MS = 2 * 60 * 60 * 1000

export function isSameCalendarMonth(aMs: number, bMs: number): boolean {
  const a = new Date(aMs)
  const b = new Date(bMs)
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth()
}

/**
 * Tidspunkt for `Preview-tur`, så den altid starter i samme kalendermåned som
 * `nowMs` (lokal dato). Kalenderens månedsvisning på desktop viser kun
 * indeværende måned.
 */
export function previewEventTimes(nowMs: number = Date.now()): {
  startAt: number
  endsAt: number
} {
  const now = new Date(nowMs)
  const nextMonthStartMs = new Date(
    now.getFullYear(),
    now.getMonth() + 1,
    1,
    0,
    0,
    0,
    0,
  ).getTime()

  for (const offsetDays of [2, 1]) {
    const candidate = nowMs + offsetDays * DAY_MS
    if (isSameCalendarMonth(candidate, nowMs)) {
      return { startAt: candidate, endsAt: candidate + TWO_HOURS_MS }
    }
  }

  // Sidste dag i måneden: læg turen senere samme dag, stadig før månedsskiftet.
  const startAt = Math.min(nowMs + TWO_HOURS_MS, nextMonthStartMs - 1)
  return { startAt, endsAt: startAt + TWO_HOURS_MS }
}

/** Samme regler som smoke-testen: uden dem rammer login en anden streng, end den der blev gemt. */
export function normalizePreviewEmail(value: string | undefined): string {
  return (value ?? '')
    .replace(/[\r\n]/g, '')
    .trim()
    .toLowerCase()
}

export function normalizePreviewPassword(value: string | undefined): string {
  return (value ?? '').replace(/[\r\n]+$/g, '')
}

/** Samme minimum som login-siden. Kortere værdier er ikke en fælles adgangskode. */
export const SHARED_PREVIEW_PASSWORD_MIN = 6

/**
 * Den fælles adgangskode, eller `null` når den mangler eller er for kort.
 * Kaster ikke: en manglende hemmelighed må ikke vælte preview-deployet.
 */
export function acceptSharedPreviewPassword(
  value: string | undefined,
): string | null {
  const password = normalizePreviewPassword(value)
  if (password.length < SHARED_PREVIEW_PASSWORD_MIN) return null
  return password
}

export function isExistingAccountError(error: unknown): boolean {
  return errorText(error).includes('already exists')
}

/** Fejlteksten må ikke rumme adressen eller adgangskoden fra `error`. */
export function safePreviewSeedError(error: unknown): Error {
  void error
  return new Error('PREVIEW_SEED_FAILED')
}

export function assertPreviewSeedAllowed(input: {
  previewSeed: string | undefined
  cloudUrl: string | undefined
}): void {
  if (input.previewSeed !== '1') {
    throw new Error('PREVIEW_SEED_DISABLED')
  }
  const url = input.cloudUrl ?? ''
  if (url.length === 0 || url.includes(PROD_DEPLOYMENT_SLUG)) {
    throw new Error('PREVIEW_SEED_REFUSED_PROD')
  }
}

function assertAllowedOnThisDeployment(): void {
  assertPreviewSeedAllowed({
    previewSeed: env.PREVIEW_SEED,
    cloudUrl: env.CONVEX_CLOUD_URL,
  })
}

async function hasPreviewMemberAccountForEmail(
  ctx: Pick<QueryCtx, 'db'>,
  email: string,
): Promise<boolean> {
  const account = await ctx.db
    .query('authAccounts')
    .withIndex('providerAndAccountId', (q) =>
      q.eq('provider', 'preview-member').eq('providerAccountId', email),
    )
    .unique()
  return account !== null
}

async function hasPreviewMemberAccountForUser(
  ctx: Pick<QueryCtx, 'db'>,
  userId: Id<'users'>,
): Promise<boolean> {
  const account = await ctx.db
    .query('authAccounts')
    .withIndex('userIdAndProvider', (q) =>
      q.eq('userId', userId).eq('provider', 'preview-member'),
    )
    .unique()
  return account !== null
}

export const isPreviewMemberProvisioned = internalQuery({
  args: { email: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args): Promise<boolean> => {
    assertAllowedOnThisDeployment()
    return await hasPreviewMemberAccountForEmail(
      ctx,
      normalizePreviewEmail(args.email),
    )
  },
})

async function ensureAllowedEmail(
  ctx: MutationCtx,
  email: string,
  isAdmin: boolean,
): Promise<void> {
  const existing = await ctx.db
    .query('allowedEmails')
    .withIndex('by_email', (q) => q.eq('email', email))
    .unique()
  if (existing === null) {
    await ctx.db.insert('allowedEmails', { email, isAdmin })
    return
  }
  if (await hasPreviewMemberAccountForEmail(ctx, email)) return
  if ((existing.isAdmin ?? false) !== isAdmin) {
    await ctx.db.patch(existing._id, { isAdmin })
  }
}

async function findUserIdForPreviewEmail(
  ctx: Pick<QueryCtx, 'db'>,
  email: string,
): Promise<Id<'users'> | null> {
  const passwordAccount = await ctx.db
    .query('authAccounts')
    .withIndex('providerAndAccountId', (q) =>
      q.eq('provider', 'password').eq('providerAccountId', email),
    )
    .unique()
  if (passwordAccount !== null) return passwordAccount.userId

  const previewAccount = await ctx.db
    .query('authAccounts')
    .withIndex('providerAndAccountId', (q) =>
      q.eq('provider', 'preview-member').eq('providerAccountId', email),
    )
    .unique()
  if (previewAccount !== null) return previewAccount.userId

  const users = await ctx.db
    .query('users')
    .withIndex('email', (q) => q.eq('email', email))
    .collect()
  const verified = users.find((u) => u.emailVerificationTime !== undefined)
  return verified?._id ?? users[0]?._id ?? null
}

/** En bruger, der allerede er oprettet, får den rolle, listen siger, medmindre prod-login styrer den. */
async function syncExistingAdmin(
  ctx: MutationCtx,
  email: string,
  isAdmin: boolean,
): Promise<void> {
  if (await hasPreviewMemberAccountForEmail(ctx, email)) return
  const userId = await findUserIdForPreviewEmail(ctx, email)
  if (userId === null) return
  if (await hasPreviewMemberAccountForUser(ctx, userId)) return
  const profile = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique()
  if (profile === null || profile.isAdmin === isAdmin) return
  await ctx.db.patch(profile._id, { isAdmin })
}

/**
 * Profil til en fælles preview-konto. Navnet sættes kun, når det mangler,
 * så et medlem kan have rettet det. En bruger logget ind via `preview-member`
 * beholder sin produktions-synkroniserede profil og admin-rolle uændret.
 */
export async function upsertSharedMemberProfile(
  ctx: MutationCtx,
  userId: Id<'users'>,
  fullName: string,
  isAdmin: boolean,
): Promise<void> {
  const existing = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique()
  if (existing === null) {
    await ctx.db.insert('profiles', {
      userId,
      fullName,
      isAdmin,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: Date.now(),
    })
    return
  }
  if (await hasPreviewMemberAccountForUser(ctx, userId)) return
  const missingName = (existing.fullName ?? '').trim().length === 0
  if (existing.isAdmin === isAdmin && !missingName) return
  await ctx.db.patch(existing._id, {
    isAdmin,
    ...(missingName ? { fullName } : {}),
  })
}

export const seedPasswordUser = internalMutation({
  args: {
    email: v.string(),
    password: v.string(),
    name: v.optional(v.string()),
  },
  returns: v.id('users'),
  handler: async (ctx, args): Promise<Id<'users'>> => {
    assertAllowedOnThisDeployment()
    const email = normalizePreviewEmail(args.email)
    const now = Date.now()
    const cleanName = args.name?.trim()

    const existingPasswordAccount = await ctx.db
      .query('authAccounts')
      .withIndex('providerAndAccountId', (q) =>
        q.eq('provider', 'password').eq('providerAccountId', email),
      )
      .unique()
    const existingPreviewAccount = await ctx.db
      .query('authAccounts')
      .withIndex('providerAndAccountId', (q) =>
        q.eq('provider', 'preview-member').eq('providerAccountId', email),
      )
      .unique()
    const existingUserByEmail = await ctx.db
      .query('users')
      .withIndex('email', (q) => q.eq('email', email))
      .first()

    let userId =
      existingPasswordAccount?.userId ??
      existingPreviewAccount?.userId ??
      existingUserByEmail?._id
    if (userId === undefined || (await ctx.db.get(userId)) === null) {
      userId = await ctx.db.insert('users', {
        email,
        ...(cleanName ? { name: cleanName } : {}),
        emailVerificationTime: now,
      })
    } else {
      const user = await ctx.db.get(userId)
      const patch: {
        email?: string
        name?: string
        emailVerificationTime?: number
      } = {}
      if (user?.email !== email) patch.email = email
      if (!user?.name && cleanName) patch.name = cleanName
      if (user?.emailVerificationTime === undefined) {
        patch.emailVerificationTime = now
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(userId, patch)
      }
    }

    const secret = await hashPassword(args.password)
    if (!(await verifyPassword(args.password, secret))) {
      throw new Error('PREVIEW_SEED_FAILED')
    }

    if (existingPasswordAccount === null) {
      await ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: email,
        secret,
        emailVerified: email,
      })
    } else {
      await ctx.db.patch(existingPasswordAccount._id, {
        userId,
        secret,
        emailVerified: email,
      })
    }

    if (args.password.length >= 8) {
      const setResult = await ctx.runMutation(
        components.authPassword.public._internal_dangerous_setPassword,
        {
          userId,
          password: args.password,
          minimumLength: 8,
        },
      )
      if (!setResult.success) {
        throw new Error('PREVIEW_SEED_FAILED')
      }
    }

    await ctx.runMutation(components.auth.public.markUserIdCreated, {
      userId,
    })

    return userId
  },
})

async function provisionSharedAccount(
  ctx: ActionCtx,
  guest: (typeof PREVIEW_GUEST_ALLOWLIST)[number],
  password: string,
): Promise<void> {
  const email = guest.email
  const alreadyProvisionedFromProd = await ctx.runQuery(
    internal.previewSeed.isPreviewMemberProvisioned,
    { email },
  )
  if (alreadyProvisionedFromProd) return
  let userId: Id<'users'>
  try {
    userId = await ctx.runMutation(internal.previewSeed.seedPasswordUser, {
      email,
      password,
      name: guest.name,
    })
  } catch (error) {
    throw safePreviewSeedError(error)
  }

  await ctx.runMutation(internal.previewSeed.ensureSharedProfile, {
    userId,
    fullName: guest.name,
    isAdmin: guest.isAdmin,
  })
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 1×1 PNG, så preview-profilen har et rigtigt billede i fillageret. */
const PREVIEW_AVATAR_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

function previewAvatarBlob(): Blob {
  const binary = atob(PREVIEW_AVATAR_PNG_BASE64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: 'image/png' })
}

async function profileIdForAllowlistName(
  ctx: MutationCtx,
  name: string,
): Promise<Id<'profiles'> | undefined> {
  const guest = PREVIEW_GUEST_ALLOWLIST.find((row) => row.name === name)
  if (guest === undefined) return undefined
  const userId = await findUserIdForPreviewEmail(ctx, guest.email)
  if (userId === null) return undefined
  const profile = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique()
  return profile?._id
}

/**
 * Novemberarrangementet i Sverige med chili con carne som hovedret.
 * Madansvarlig sættes, når Troels' preview-konto findes. Et nyt kald
 * lægger ikke turen ind igen og overskriver ikke en rettet hovedret.
 */
async function ensureSwedenNovemberMeal(
  ctx: MutationCtx,
  createdBy: Id<'profiles'>,
): Promise<void> {
  const existing = await ctx.db
    .query('events')
    .filter((q) => q.eq(q.field('title'), SWEDEN_NOVEMBER_EVENT_TITLE))
    .first()
  const eventId =
    existing?._id ??
    (await ctx.db.insert('events', {
      title: SWEDEN_NOVEMBER_EVENT_TITLE,
      description:
        'Novemberarrangement i Sverige. Hovedretten er chili con carne.',
      location: 'Loshult, Sverige',
      startAt: SWEDEN_NOVEMBER_START,
      endAt: SWEDEN_NOVEMBER_END,
      endsAt: SWEDEN_NOVEMBER_END,
      createdBy,
      isPublic: false,
      attendingCount: 0,
      waitlistedCount: 0,
      approvedGuestCount: 0,
      createdAt: Date.now(),
    }))

  const buyerId = await profileIdForAllowlistName(ctx, 'Troels')
  const meal = await ctx.db
    .query('eventMeals')
    .withIndex('by_event', (q) => q.eq('eventId', eventId))
    .unique()
  if (meal === null) {
    await ctx.db.insert('eventMeals', {
      eventId,
      mainDish: SWEDEN_NOVEMBER_MAIN_DISH,
      ...(buyerId === undefined ? {} : { buyerId }),
    })
    return
  }
  if (meal.buyerId === undefined && buyerId !== undefined) {
    await ctx.db.patch(meal._id, { buyerId })
  }
}

/**
 * Medlemskab og prøvedata. Kaldes kun fra `applySample` (som har vagten) og
 * fra testen. Titlerne er stabile, så et nyt preview-build ikke lægger
 * dubletter ind.
 */
export async function writePreviewSample(
  ctx: MutationCtx,
  userId: Id<'users'>,
): Promise<void> {
  const user = await ctx.db.get(userId)
  const account = await ctx.db
    .query('authAccounts')
    .withIndex('userIdAndProvider', (q) =>
      q.eq('userId', userId).eq('provider', 'password'),
    )
    .unique()
  const rawEmail = account?.providerAccountId ?? user?.email
  if (typeof rawEmail !== 'string' || !rawEmail.includes('@')) {
    throw new Error('PREVIEW_SEED_FAILED')
  }
  const email = rawEmail.trim().toLowerCase()

  await ensureAllowedEmail(ctx, email, false)
  for (const guest of PREVIEW_GUEST_ALLOWLIST) {
    await ensureAllowedEmail(ctx, guest.email, guest.isAdmin)
    await syncExistingAdmin(ctx, guest.email, guest.isAdmin)
  }

  const existingProfile = await ctx.db
    .query('profiles')
    .withIndex('by_user', (q) => q.eq('userId', userId))
    .unique()
  let profileId = existingProfile?._id
  if (profileId === undefined) {
    profileId = await ctx.db.insert('profiles', {
      userId,
      fullName: PREVIEW_MEMBER_NAME,
      isAdmin: false,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: Date.now(),
    })
  }

  const retiredTitles = new Set<string>(RETIRED_PREVIEW_ACTIVITIES)
  const existingActivities = await ctx.db.query('activities').collect()
  for (const row of existingActivities) {
    if (retiredTitles.has(row.title)) await ctx.db.delete(row._id)
  }

  for (const sample of CLUB_ACTIVITIES) {
    const existing = await ctx.db
      .query('activities')
      .filter((q) => q.eq(q.field('title'), sample.title))
      .first()
    // Et ældre preview kan have rækken med forkert rækkefølge, ikon eller
    // uden link. Felterne skrives om, så siden matcher den nuværende app.
    // `undefined` fjerner et felt, der ikke hører til aktiviteten.
    // `undefined` på et patch fjerner feltet. På insert skal feltet udelades.
    const fields = {
      description: sample.description,
      sortOrder: sample.sortOrder,
      icon: sample.icon,
      linkUrl: sample.linkUrl,
      linkLabel: sample.linkLabel,
    }
    if (existing !== null) {
      await ctx.db.patch(existing._id, fields)
      continue
    }
    await ctx.db.insert('activities', {
      title: sample.title,
      description: sample.description,
      sortOrder: sample.sortOrder,
      ...(sample.icon ? { icon: sample.icon } : {}),
      ...(sample.linkUrl
        ? { linkUrl: sample.linkUrl, linkLabel: sample.linkLabel }
        : {}),
      createdAt: Date.now(),
    })
  }

  const existingEvent = await ctx.db
    .query('events')
    .filter((q) => q.eq(q.field('title'), PREVIEW_EVENT_TITLE))
    .first()
  const nowMs = Date.now()
  const { startAt, endsAt } = previewEventTimes(nowMs)
  if (existingEvent === null) {
    await ctx.db.insert('events', {
      title: PREVIEW_EVENT_TITLE,
      description: 'En åben tur, så kalenderen kan prøves i previewet.',
      location: 'Skoven',
      startAt,
      endAt: endsAt,
      endsAt,
      createdBy: profileId,
      isPublic: true,
      attendingCount: 0,
      waitlistedCount: 0,
      approvedGuestCount: 0,
      createdAt: nowMs,
    })
  } else if (
    existingEvent.endsAt < nowMs ||
    !isSameCalendarMonth(existingEvent.startAt, nowMs)
  ) {
    // Previewet kan krydse et månedsskifte eller leve længere end turen.
    // Kalenderens månedsvisning på desktop viser kun indeværende måned, og
    // en tur i fortiden forsvinder fra den offentlige kalender.
    await ctx.db.patch(existingEvent._id, {
      startAt,
      endAt: endsAt,
      endsAt,
    })
  }

  await ensureSwedenNovemberMeal(ctx, profileId)

  const existingKabale = await ctx.db
    .query('gameScores')
    .withIndex('by_player_game_score', (q) =>
      q.eq('playerId', profileId).eq('game', 'kabale'),
    )
    .first()
  if (existingKabale === null) {
    await ctx.db.insert('gameScores', {
      game: 'kabale',
      playerId: profileId,
      playerName: PREVIEW_MEMBER_NAME,
      score: PREVIEW_KABALE_SCORE,
      lines: 40,
      level: 1,
      durationSeconds: 180,
      createdAt: Date.now(),
    })
  }

  const existingObservation = await ctx.db
    .query('observations')
    .filter((q) => q.eq(q.field('species'), PREVIEW_OBSERVATION_SPECIES))
    .first()
  if (existingObservation === null) {
    const now = Date.now()
    const day = new Date(now).toISOString().slice(0, 10)
    await ctx.db.insert('observations', {
      species: PREVIEW_OBSERVATION_SPECIES,
      location: 'Skovstien',
      observedOn: day,
      notes: 'Så den krydse stien i previewet.',
      latitude: 55.67,
      longitude: 12.52,
      createdById: profileId,
      createdByName: PREVIEW_MEMBER_NAME,
      createdAt: now,
      updatedAt: now,
    })
  }

  const existingPhoto = await ctx.db
    .query('photos')
    .filter((q) => q.eq(q.field('caption'), PREVIEW_PHOTO_CAPTION))
    .first()
  if (existingPhoto === null) {
    const storageId = await ctx.storage.store(previewAvatarBlob())
    const now = Date.now()
    const photoId = await ctx.db.insert('photos', {
      storageId,
      optimizedStorageId: storageId,
      thumbnailStorageId: storageId,
      width: 1,
      height: 1,
      caption: PREVIEW_PHOTO_CAPTION,
      albumKey: 'without-event',
      uploaderId: profileId,
      createdAt: now,
      optimizationStatus: 'ready',
      optimizationAttempts: 0,
      optimizationCompletedAt: now,
      commentCount: 0,
    })
    const album = await ctx.db
      .query('photoAlbums')
      .withIndex('by_album_key', (q) => q.eq('albumKey', 'without-event'))
      .unique()
    if (album === null) {
      await ctx.db.insert('photoAlbums', {
        albumKey: 'without-event',
        photoCount: 1,
        latestPhotoAt: now,
        coverPhotoId: photoId,
        coverThumbnailStorageId: storageId,
        coverOptimizedStorageId: storageId,
        coverCreatedAt: now,
      })
    }
  }

  const existingChat = await ctx.db
    .query('messages')
    .withIndex('by_client_id', (q) => q.eq('clientId', PREVIEW_CHAT_CLIENT_ID))
    .unique()
  if (existingChat === null) {
    await ctx.db.insert('messages', {
      room: 'general',
      authorId: profileId,
      content: PREVIEW_CHAT_TEXT,
      messageType: 'text',
      mentions: [],
      createdAt: Date.now(),
      clientId: PREVIEW_CHAT_CLIENT_ID,
    })
  }

  const profile = await ctx.db.get(profileId)
  if (profile !== null && profile.avatarStorageId === undefined) {
    const storageId = await ctx.storage.store(previewAvatarBlob())
    const avatarUrl = await ctx.storage.getUrl(storageId)
    if (avatarUrl !== null) {
      await ctx.db.patch(profileId, { avatarStorageId: storageId, avatarUrl })
    }
  }
}

export const userIdForAccount = internalQuery({
  args: { accountId: v.string() },
  returns: v.union(v.id('users'), v.null()),
  handler: async (ctx, args): Promise<Id<'users'> | null> => {
    assertAllowedOnThisDeployment()
    return await findUserIdForPreviewEmail(
      ctx,
      normalizePreviewEmail(args.accountId),
    )
  },
})

/** Sæt Troels som madansvarlig, når hans preview-konto findes. */
export const assignSwedenMealBuyer = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    assertAllowedOnThisDeployment()
    const event = await ctx.db
      .query('events')
      .filter((q) => q.eq(q.field('title'), SWEDEN_NOVEMBER_EVENT_TITLE))
      .first()
    if (event === null) return null
    const buyerId = await profileIdForAllowlistName(ctx, 'Troels')
    if (buyerId === undefined) return null
    const meal = await ctx.db
      .query('eventMeals')
      .withIndex('by_event', (q) => q.eq('eventId', event._id))
      .unique()
    if (meal === null || meal.buyerId !== undefined) return null
    await ctx.db.patch(meal._id, { buyerId })
    return null
  },
})

export const applySample = internalMutation({
  args: { userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    assertAllowedOnThisDeployment()
    await writePreviewSample(ctx, args.userId)
    return null
  },
})

/**
 * Fjerner en auth-bruger, så adressen kan oprettes forfra.
 * Adgangslisten røres ikke, og der sendes ingen mail.
 */
export async function removePasswordSignup(
  ctx: MutationCtx,
  email: string,
): Promise<boolean> {
  const account = await ctx.db
    .query('authAccounts')
    .withIndex('providerAndAccountId', (q) =>
      q.eq('provider', 'password').eq('providerAccountId', email),
    )
    .unique()
  const usersByEmail = await ctx.db
    .query('users')
    .withIndex('email', (q) => q.eq('email', email))
    .collect()
  const userIds = [
    ...new Set<Id<'users'>>([
      ...(account ? [account.userId] : []),
      ...usersByEmail.map((u) => u._id),
    ]),
  ]
  if (userIds.length === 0) return false

  for (const userId of userIds) {
    const v2Sessions = await ctx.runQuery(components.auth.public.listSessions, {
      userId,
    })
    if (v2Sessions.length > 0) {
      await ctx.runMutation(components.auth.public.revokeSessions, {
        sessionIds: v2Sessions.map((s) => s.sessionId),
      })
    }
    await ctx.runMutation(components.authEmail.verifiedEmails.deleteUser, {
      userId,
    })

    const sessions = await ctx.db
      .query('authSessions')
      .withIndex('userId', (q) => q.eq('userId', userId))
      .collect()
    for (const session of sessions) {
      const tokens = await ctx.db
        .query('authRefreshTokens')
        .withIndex('sessionId', (q) => q.eq('sessionId', session._id))
        .collect()
      for (const token of tokens) await ctx.db.delete(token._id)
      await ctx.db.delete(session._id)
    }

    const accounts = await ctx.db
      .query('authAccounts')
      .withIndex('userIdAndProvider', (q) => q.eq('userId', userId))
      .collect()
    for (const row of accounts) {
      const codes = await ctx.db
        .query('authVerificationCodes')
        .withIndex('accountId', (q) => q.eq('accountId', row._id))
        .collect()
      for (const code of codes) await ctx.db.delete(code._id)
      await ctx.db.delete(row._id)
    }

    const profile = await ctx.db
      .query('profiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique()
    if (profile !== null) await ctx.db.delete(profile._id)

    const user = await ctx.db.get(userId)
    if (user !== null) await ctx.db.delete(userId)
  }
  return true
}

/** Står til en manuel oprydning. `ensure` kalder den ikke, så Grok Bot bliver. */
export const forgetAgentmailSignup = internalMutation({
  args: {},
  returns: v.object({ removed: v.boolean() }),
  handler: async (ctx): Promise<{ removed: boolean }> => {
    assertAllowedOnThisDeployment()
    const removed = await removePasswordSignup(ctx, PREVIEW_AGENTMAIL_ADDRESS)
    return { removed }
  },
})

/**
 * Om gæsteadresserne ligger på listen. Returværdien er kun tal, så loggen
 * ikke skriver adresserne. `accounts` er auth-brugere for netop de adresser.
 */
export const guestAllowlistReady = internalQuery({
  args: {},
  returns: v.object({
    listed: v.number(),
    expected: v.number(),
    accounts: v.number(),
    allowlistAdmins: v.number(),
    expectedAdmins: v.number(),
    martinAdmin: v.boolean(),
    martinHasProfile: v.boolean(),
  }),
  handler: async (
    ctx,
  ): Promise<{
    listed: number
    expected: number
    accounts: number
    allowlistAdmins: number
    expectedAdmins: number
    martinAdmin: boolean
    martinHasProfile: boolean
  }> => {
    assertAllowedOnThisDeployment()
    let listed = 0
    let accounts = 0
    let allowlistAdmins = 0
    let martinAdmin = false
    let martinHasProfile = false
    for (const guest of PREVIEW_GUEST_ALLOWLIST) {
      const allowed = await ctx.db
        .query('allowedEmails')
        .withIndex('by_email', (q) => q.eq('email', guest.email))
        .unique()
      if (allowed !== null) listed += 1
      if (allowed?.isAdmin === true) allowlistAdmins += 1
      const userId = await findUserIdForPreviewEmail(ctx, guest.email)
      if (userId !== null) accounts += 1
      if (guest.email === PREVIEW_MARTIN_EMAIL && userId !== null) {
        const profile = await ctx.db
          .query('profiles')
          .withIndex('by_user', (q) => q.eq('userId', userId))
          .unique()
        martinHasProfile = profile !== null
        martinAdmin = profile?.isAdmin === true
      }
    }
    return {
      listed,
      expected: PREVIEW_GUEST_ALLOWLIST.length,
      accounts,
      allowlistAdmins,
      expectedAdmins: PREVIEW_GUEST_ALLOWLIST.filter((guest) => guest.isAdmin)
        .length,
      martinAdmin,
      martinHasProfile,
    }
  },
})

export const ensureSharedProfile = internalMutation({
  args: {
    userId: v.id('users'),
    fullName: v.string(),
    isAdmin: v.boolean(),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    assertAllowedOnThisDeployment()
    await upsertSharedMemberProfile(
      ctx,
      args.userId,
      args.fullName,
      args.isAdmin,
    )
    return null
  },
})

export const ensure = internalAction({
  args: {},
  returns: v.object({
    ok: v.literal(true),
    sharedAccounts: v.number(),
    sharedSkipped: v.boolean(),
  }),
  handler: async (
    ctx,
  ): Promise<{ ok: true; sharedAccounts: number; sharedSkipped: boolean }> => {
    assertAllowedOnThisDeployment()

    const email = normalizePreviewEmail(env.PREVIEW_TEST_EMAIL)
    const password = normalizePreviewPassword(env.PREVIEW_TEST_PASSWORD)
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || password.length < 8) {
      throw new Error('PREVIEW_SEED_INVALID')
    }

    let userId: Id<'users'>
    try {
      userId = await ctx.runMutation(internal.previewSeed.seedPasswordUser, {
        email,
        password,
        name: PREVIEW_MEMBER_NAME,
      })
    } catch (error) {
      throw safePreviewSeedError(error)
    }

    await ctx.runMutation(internal.previewSeed.applySample, { userId })
    // Bekræftelse er slået til. Testbrugeren skal kunne logge ind, selv om
    // previewet ikke sender mails.
    await ctx.runMutation(internal.previewSeed.markAccountVerified, { email })

    // Mangler hemmeligheden, springes de fælles konti over. Testbrugeren
    // ovenfor er allerede oprettet, og produktion afvises før dette punkt.
    const sharedPassword = acceptSharedPreviewPassword(
      env.PREVIEW_SHARED_PASSWORD,
    )
    if (sharedPassword === null) {
      return { ok: true, sharedAccounts: 0, sharedSkipped: true }
    }
    for (const guest of PREVIEW_GUEST_ALLOWLIST) {
      await provisionSharedAccount(ctx, guest, sharedPassword)
    }
    // Madplanen lægges ind, før de fælles konti findes. Troels sættes
    // bagefter, når hans profil er oprettet.
    await ctx.runMutation(internal.previewSeed.assignSwedenMealBuyer, {})
    return {
      ok: true,
      sharedAccounts: PREVIEW_GUEST_ALLOWLIST.length,
      sharedSkipped: false,
    }
  },
})

export const markAccountVerified = internalMutation({
  args: { email: v.string() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    assertAllowedOnThisDeployment()
    await markPasswordAccountVerified(ctx, normalizePreviewEmail(args.email))
    return null
  },
})

/** Sætter e-mailen som bekræftet på adgangskode-kontoen. */
export async function markPasswordAccountVerified(
  ctx: MutationCtx,
  email: string,
): Promise<void> {
  const account = await ctx.db
    .query('authAccounts')
    .withIndex('providerAndAccountId', (q) =>
      q.eq('provider', 'password').eq('providerAccountId', email),
    )
    .unique()
  if (account === null) return
  await ctx.db.patch(account._id, { emailVerified: email })
  const user = await ctx.db.get(account.userId)
  if (user !== null && user.emailVerificationTime === undefined) {
    await ctx.db.patch(user._id, { emailVerificationTime: Date.now() })
  }
}
