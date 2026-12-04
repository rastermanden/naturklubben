/// <reference types="vite/client" />
import { ConvexError } from 'convex/values'
import { describe, expect, it } from 'vitest'
import {
  createTestConvex,
  withAuthUser,
  type TestConvexInstance,
} from '../test/convexTestAuth'
import { api } from './_generated/api'
import {
  HORNFISK_MAX_FISH,
  HORNFISK_MAX_GRAMS,
  HORNFISK_MIN_GRAMS,
  hornfiskScoreIsPlausible,
} from './hornfiskRules'

async function seedMember(t: TestConvexInstance, email: string) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email })
    const profileId = await ctx.db.insert('profiles', {
      userId,
      fullName: 'Spiller',
      isAdmin: false,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: 1,
    })
    return { userId, profileId }
  })
}

describe('hornfiskScoreIsPlausible', () => {
  it('kender loftet på 18 fisk (3,2 sekunder pr. fisk på 60 sekunder)', () => {
    expect(HORNFISK_MAX_FISH).toBe(18)
  })

  it('godkender rigtige partier og afviser umulige', () => {
    expect(hornfiskScoreIsPlausible(0, 0, 1, 60)).toBe(true)
    expect(hornfiskScoreIsPlausible(150, 1, 1, 60)).toBe(true)
    expect(hornfiskScoreIsPlausible(900, 1, 1, 60)).toBe(true)
    expect(hornfiskScoreIsPlausible(18 * 900, 18, 1, 60)).toBe(true)

    expect(hornfiskScoreIsPlausible(149, 1, 1, 60)).toBe(false)
    expect(hornfiskScoreIsPlausible(901, 1, 1, 60)).toBe(false)
    expect(hornfiskScoreIsPlausible(10, 0, 1, 60)).toBe(false)
    expect(hornfiskScoreIsPlausible(19 * 150, 19, 1, 60)).toBe(false)
    expect(hornfiskScoreIsPlausible(150, 1, 2, 60)).toBe(false)
    expect(hornfiskScoreIsPlausible(150, 1, 1, 59)).toBe(false)
    expect(hornfiskScoreIsPlausible(150, 1, 1, 61)).toBe(false)
    expect(hornfiskScoreIsPlausible(150.5, 1, 1, 60)).toBe(false)
  })
})

describe('games.submit hornfisk', () => {
  it('gemmer et rigtigt parti på resultatlisten og under seneste spil', async () => {
    const t = createTestConvex()
    const spiller = await seedMember(t, 'spiller@example.com')
    const asPlayer = await withAuthUser(t, spiller.userId)

    await asPlayer.mutation(api.games.submit, {
      game: 'hornfisk',
      score: 1240,
      lines: 3,
      level: 1,
      durationSeconds: 60,
    })

    const board = await asPlayer.query(api.games.leaderboard, {
      game: 'hornfisk',
    })
    expect(board).toEqual([
      expect.objectContaining({
        game: 'hornfisk',
        playerId: spiller.profileId,
        score: 1240,
        lines: 3,
      }),
    ])
    const recent = await asPlayer.query(api.games.recent, { game: 'hornfisk' })
    expect(recent).toHaveLength(1)
  })

  it('afviser for mange fisk, umulige gram og forkert varighed', async () => {
    const t = createTestConvex()
    const spiller = await seedMember(t, 'spiller@example.com')
    const asPlayer = await withAuthUser(t, spiller.userId)

    const badCases = [
      {
        score: (HORNFISK_MAX_FISH + 1) * HORNFISK_MIN_GRAMS,
        lines: HORNFISK_MAX_FISH + 1,
        level: 1,
        durationSeconds: 60,
      },
      {
        score: HORNFISK_MAX_GRAMS + 1,
        lines: 1,
        level: 1,
        durationSeconds: 60,
      },
      {
        score: HORNFISK_MIN_GRAMS - 1,
        lines: 1,
        level: 1,
        durationSeconds: 60,
      },
      { score: 500, lines: 1, level: 1, durationSeconds: 30 },
      { score: 500, lines: 1, level: 2, durationSeconds: 60 },
    ]
    for (const bad of badCases) {
      const failure = await asPlayer
        .mutation(api.games.submit, { game: 'hornfisk', ...bad })
        .then(
          () => null,
          (error: unknown) => error,
        )
      expect(failure).toBeInstanceOf(ConvexError)
      expect((failure as ConvexError<string>).data).toBe('SCORE_NOT_PLAUSIBLE')
    }
    const board = await asPlayer.query(api.games.leaderboard, {
      game: 'hornfisk',
    })
    expect(board).toEqual([])
  })
})
