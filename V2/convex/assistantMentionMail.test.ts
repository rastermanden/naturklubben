/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createTestConvex,
  testEnv,
  withAuthUser,
  type TestConvexInstance,
} from '../test/convexTestAuth'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { DEFAULT_ASSISTANT_EMAIL } from './assistantMention'

async function seedProfile(
  t: TestConvexInstance,
  email: string,
  fullName: string,
  isAdmin = false,
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email })
    await ctx.db.insert('authAccounts', {
      userId,
      provider: 'password',
      providerAccountId: email,
      secret: 'not-a-real-secret',
    })
    const profileId = await ctx.db.insert('profiles', {
      userId,
      fullName,
      isAdmin,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: 1,
    })
    return { userId, profileId }
  })
}

async function mailCount(t: TestConvexInstance) {
  return await t.run(async (ctx) => {
    const rows = await ctx.db.query('assistantMentionMails').collect()
    return rows.length
  })
}

async function send(
  t: TestConvexInstance,
  userId: Id<'users'>,
  args: {
    clientId: string
    content: string
    room?: 'general' | 'admin'
    mentions?: Id<'profiles'>[]
  },
) {
  return await (
    await withAuthUser(t, userId)
  ).mutation(api.chat.sendMessage, {
    clientId: args.clientId,
    room: args.room ?? 'general',
    content: args.content,
    ...(args.mentions ? { mentions: args.mentions } : {}),
  })
}

describe('omtale-mail', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sender én mail for tekst og for et gemt id, ikke for assistenten selv', async () => {
    vi.useFakeTimers()
    const t = createTestConvex()
    const bot = await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin', true)

    await send(t, member.userId, { clientId: 'tekst', content: 'Hej Grok' })
    await send(t, member.userId, {
      clientId: 'id',
      content: 'kan du se det her',
      mentions: [bot.profileId],
    })
    await send(t, member.userId, {
      clientId: 'admin',
      room: 'admin',
      content: '@Grok Bot',
    })
    await send(t, member.userId, { clientId: 'andre', content: 'hej Kasper' })
    await send(t, bot.userId, { clientId: 'selv', content: 'Jeg er Grok Bot' })
    await send(t, member.userId, { clientId: 'tekst', content: 'Hej Grok' })

    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await mailCount(t)).toBe(3)
  })

  it('bruger stadig ASSISTANT_MENTION_EMAIL, også når chat-adressen er sat', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    testEnv().RESEND_API_KEY = 're_test_mention_mail'
    testEnv().ASSISTANT_CHAT_EMAIL = 'chat-inbox@example.com'
    testEnv().ASSISTANT_MENTION_EMAIL = 'mention-inbox@example.com'
    try {
      const t = createTestConvex()
      await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
      const member = await seedProfile(t, 'martin@example.com', 'Martin', true)
      await send(t, member.userId, { clientId: 'omtale', content: 'Hej Grok' })
      await t.finishAllScheduledFunctions(vi.runAllTimers)
      const bodies = (
        fetchMock.mock.calls as unknown as Array<[unknown, RequestInit?]>
      ).flatMap(([url, init]) => {
        if (!String(url).includes('api.resend.com') || init?.body == null) {
          return []
        }
        return [JSON.parse(String(init.body))]
      })
      expect(bodies).toHaveLength(1)
      expect(bodies[0]?.to).toEqual(['mention-inbox@example.com'])
      expect(bodies[0]?.subject).toBe('Omtale i Chat')
    } finally {
      vi.unstubAllGlobals()
      delete testEnv().RESEND_API_KEY
      delete testEnv().ASSISTANT_CHAT_EMAIL
      delete testEnv().ASSISTANT_MENTION_EMAIL
    }
  })

  it('sender ikke i preview, selv om Resend-nøglen er sat', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    testEnv().PREVIEW_SEED = '1'
    testEnv().RESEND_API_KEY = 're_test_preview_skal_ikke_bruges'
    try {
      const t = createTestConvex()
      await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
      const member = await seedProfile(t, 'martin@example.com', 'Martin', true)
      await send(t, member.userId, { clientId: 'preview', content: 'Hej Grok' })
      await t.finishAllScheduledFunctions(vi.runAllTimers)
      expect(await mailCount(t)).toBe(0)
      expect(fetchMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
      delete testEnv().PREVIEW_SEED
      delete testEnv().RESEND_API_KEY
    }
  })
})
