/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import {
  createTestConvex,
  withAuthUser,
  type TestConvexInstance,
} from '../test/convexTestAuth'
import { ConvexError } from 'convex/values'
import { api, internal } from './_generated/api'
import { clampActivityLimit } from './calendar'
import { containsMemberOnlyTerm, MEMBER_ONLY_TERM } from './memberOnlyTerm'

const TERM = MEMBER_ONLY_TERM
const DAY = 24 * 60 * 60 * 1000

async function seedActivity(
  t: TestConvexInstance,
  activity: {
    title: string
    description: string
    sortOrder: number
    linkUrl?: string
    linkLabel?: string
  },
) {
  await t.run(async (ctx) => {
    await ctx.db.insert('activities', {
      ...activity,
      createdAt: activity.sortOrder,
    })
  })
}

async function seedMember(t: TestConvexInstance) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email: 'medlem@example.com' })
    await ctx.db.insert('profiles', {
      userId,
      fullName: 'Medlem',
      isAdmin: false,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: 1,
    })
    return userId
  })
}

async function seedPublicEvent(
  t: TestConvexInstance,
  event: { title: string; description?: string; location?: string },
) {
  const startAt = Date.now() + DAY
  await t.run(async (ctx) => {
    await ctx.db.insert('events', {
      title: event.title,
      description: event.description,
      location: event.location,
      startAt,
      endsAt: startAt + DAY,
      isPublic: true,
      attendingCount: 0,
      waitlistedCount: 0,
      approvedGuestCount: 0,
      createdAt: startAt,
    })
  })
}

describe('medlemsudtrykket', () => {
  it('rammer mellemrum, bindestreg og understreg, ikke forkortelsen', () => {
    for (const value of [
      'bøssetennisgolf',
      'BøsseTennisGolf',
      'bøsse tennis golf',
      'bosse-tennis',
      'bøssen tennis',
      'bøsse_tennis',
      'bøsse--tennis',
      'bøsse–tennis',
      'bøsse—tennis',
      'bøsse\u00a0tennis',
      'bøsse\u2011tennis',
      'bøsse/tennis',
    ]) {
      expect(containsMemberOnlyTerm(value), value).toBe(true)
    }
    expect(containsMemberOnlyTerm('BTG-turneringer')).toBe(false)
    expect(containsMemberOnlyTerm('bøsse')).toBe(false)
    expect(containsMemberOnlyTerm('tennis')).toBe(false)
    expect(containsMemberOnlyTerm(null)).toBe(false)
    expect(MEMBER_ONLY_TERM.test(MEMBER_ONLY_TERM.source)).toBe(false)
  })

  it('kræver et ikke-negativt heltal og klemmer over loftet', async () => {
    const t = createTestConvex()
    await seedActivity(t, {
      title: 'Hornfisk',
      description: 'Ture ved kysten.',
      sortOrder: 1,
    })

    await expect(
      t.query(api.calendar.activities, { limit: -1 }),
    ).rejects.toThrow('ACTIVITY_LIMIT_INVALID')
    await expect(
      t.query(api.calendar.activities, { limit: 1.5 }),
    ).rejects.toThrow('ACTIVITY_LIMIT_INVALID')

    expect(clampActivityLimit(undefined)).toBe(200)
    expect(clampActivityLimit(0)).toBe(0)
    expect(clampActivityLimit(3)).toBe(3)
    expect(clampActivityLimit(10_000)).toBe(200)
    expect(() => clampActivityLimit(Number.POSITIVE_INFINITY)).toThrow(
      ConvexError,
    )

    const rows = await t.query(api.calendar.activities, { limit: 10_000 })
    expect(rows.map((activity) => activity.title)).toEqual(['Hornfisk'])
    const none = await t.query(api.calendar.activities, { limit: 0 })
    expect(none).toEqual([])
  })
})

describe('medlemsudtryk i offentlige svar', () => {
  it('udelader aktiviteter for en gæst og giver dem til et medlem', async () => {
    const t = createTestConvex()
    await seedActivity(t, {
      title: 'BøsseTennisGolf',
      description: 'Turneringen.',
      sortOrder: 1,
      linkUrl: 'https://example.test/bosse-tennis',
      linkLabel: 'Se BøsseTennisGolf-siden',
    })
    await seedActivity(t, {
      title: 'Fredag',
      description: 'Kom til bøssetennisgolf.',
      sortOrder: 2,
    })
    await seedActivity(t, {
      title: 'Lørdag',
      description: 'En tur.',
      sortOrder: 3,
      linkLabel: 'bøsse tennis golf',
      linkUrl: 'https://example.test/tur',
    })
    await seedActivity(t, {
      title: 'Bøsse-tennis',
      description: 'Kort.',
      sortOrder: 4,
    })
    await seedActivity(t, {
      title: 'bøssen tennis',
      description: 'Ekstra.',
      sortOrder: 7,
    })
    await seedActivity(t, {
      title: 'bøsse_tennis',
      description: 'Ekstra.',
      sortOrder: 8,
    })
    await seedActivity(t, {
      title: 'bøsse–tennis',
      description: 'Ekstra.',
      sortOrder: 9,
    })
    await seedActivity(t, {
      title: 'Hornfisk',
      description: 'Ture ved kysten.',
      sortOrder: 5,
    })
    await seedActivity(t, {
      title: 'BTG-note',
      description: 'Kun forkortelsen.',
      sortOrder: 6,
    })

    const guest = await t.query(api.calendar.activities, {})
    expect(JSON.stringify(guest)).not.toMatch(TERM)
    expect(guest.map((activity) => activity.title)).toEqual([
      'Hornfisk',
      'BTG-note',
    ])

    const guestLimited = await t.query(api.calendar.activities, { limit: 1 })
    expect(JSON.stringify(guestLimited)).not.toMatch(TERM)
    expect(guestLimited.map((activity) => activity.title)).toEqual(['Hornfisk'])

    const userId = await seedMember(t)
    const member = await (
      await withAuthUser(t, userId)
    ).query(api.calendar.activities, { limit: 1 })
    expect(member.map((activity) => activity.title)).toEqual([
      'BøsseTennisGolf',
    ])
    expect(JSON.stringify(member)).toMatch(TERM)
  })

  it('udelader aktiviteter for en session uden profil', async () => {
    const t = createTestConvex()
    await seedActivity(t, {
      title: 'BøsseTennisGolf',
      description: 'Turneringen.',
      sortOrder: 1,
    })
    await seedActivity(t, {
      title: 'Hornfisk',
      description: 'Ture ved kysten.',
      sortOrder: 2,
    })
    const userId = await t.run(async (ctx) =>
      ctx.db.insert('users', { email: 'ny@example.com' }),
    )

    const rows = await (
      await withAuthUser(t, userId)
    ).query(api.calendar.activities, {})
    expect(JSON.stringify(rows)).not.toMatch(TERM)
    expect(rows.map((activity) => activity.title)).toEqual(['Hornfisk'])
  })

  it('udelader åbne begivenheder for en gæst og giver dem til et medlem', async () => {
    const t = createTestConvex()
    await seedPublicEvent(t, { title: 'Åben tur', description: 'En tur.' })
    await seedPublicEvent(t, { title: 'bossetennis om søndagen' })
    await seedPublicEvent(t, {
      title: 'Cup',
      description: 'BøsseTennisGolf i hallen',
    })
    await seedPublicEvent(t, {
      title: 'Ude',
      location: 'bøsse tennis bane',
    })

    const guest = await t.query(api.calendar.publicEvents, { dayStart: 0 })
    expect(JSON.stringify(guest)).not.toMatch(TERM)
    expect(guest.map((event) => event.title)).toEqual(['Åben tur'])

    const userId = await seedMember(t)
    const member = await (
      await withAuthUser(t, userId)
    ).query(api.calendar.publicEvents, { dayStart: 0 })
    expect(member.map((event) => event.title).sort()).toEqual(
      ['Åben tur', 'Cup', 'Ude', 'bossetennis om søndagen'].sort(),
    )
    expect(JSON.stringify(member)).toMatch(TERM)
  })

  it('udelader udtrykket fra det offentlige kalenderfeed', async () => {
    const t = createTestConvex()
    await seedPublicEvent(t, { title: 'Åben tur', location: 'Skoven' })
    await seedPublicEvent(t, { title: 'BøsseTennisGolf-cup' })
    await seedPublicEvent(t, {
      title: 'Banen',
      location: 'bosse-tennis',
    })
    await seedPublicEvent(t, {
      title: 'Cup',
      description: 'bøsse tennis golf står kun i beskrivelsen',
    })

    const feed = await t.query(internal.calendar.feedEvents, {})
    expect(JSON.stringify(feed)).not.toMatch(TERM)
    expect(feed.map((event) => event.title).sort()).toEqual(
      ['Cup', 'Åben tur'].sort(),
    )
  })
})
