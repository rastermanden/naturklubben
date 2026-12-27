/// <reference types="vite/client" />
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createTestConvex,
  testEnv,
  withAuthUser,
  type TestConvexInstance,
} from '../test/convexTestAuth'
import { api, internal } from './_generated/api'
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

async function chatMailCount(t: TestConvexInstance) {
  return await t.run(async (ctx) => {
    const rows = await ctx.db.query('assistantChatMails').collect()
    return rows.length
  })
}

async function mentionMailCount(t: TestConvexInstance) {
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
    attachments?: { storageId: Id<'_storage'> }[]
  },
) {
  return await (
    await withAuthUser(t, userId)
  ).mutation(api.chat.sendMessage, {
    clientId: args.clientId,
    room: args.room ?? 'general',
    content: args.content,
    ...(args.mentions ? { mentions: args.mentions } : {}),
    ...(args.attachments ? { attachments: args.attachments } : {}),
  })
}

function resendBodies(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls
    .filter(([url]) => String(url).includes('api.resend.com'))
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)))
}

async function storeJpeg(t: TestConvexInstance): Promise<Id<'_storage'>> {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(
      new Blob(['jpeg-bytes'], { type: 'image/jpeg' }),
    )
    await (
      ctx.db as unknown as {
        patch: (
          id: Id<'_storage'>,
          value: { contentType: string },
        ) => Promise<void>
      }
    ).patch(storageId, { contentType: 'image/jpeg' })
    return storageId
  })
}

describe('ny-besked-mail', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    delete testEnv().PREVIEW_SEED
    delete testEnv().RESEND_API_KEY
    delete testEnv().ASSISTANT_CHAT_EMAIL
    delete testEnv().ASSISTANT_MENTION_EMAIL
  })

  it('sender for en chatbesked og en admin-chatbesked', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    testEnv().RESEND_API_KEY = 're_test_chat_mail'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin', true)

    await send(t, member.userId, {
      clientId: 'chat',
      content: 'Hej <alle>',
    })
    await send(t, member.userId, {
      clientId: 'admin',
      room: 'admin',
      content: 'Hej admin',
    })

    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await chatMailCount(t)).toBe(2)
    expect(await mentionMailCount(t)).toBe(0)
    const bodies = resendBodies(fetchMock)
    expect(bodies.map((body) => body.subject).sort()).toEqual([
      'Ny besked i Admin-chat',
      'Ny besked i Chat',
    ])
    const chatMail = bodies.find((body) => body.subject === 'Ny besked i Chat')
    expect(chatMail?.to).toEqual([DEFAULT_ASSISTANT_EMAIL])
    expect(chatMail?.text).toContain('Martin')
    expect(chatMail?.text).toContain('Hej <alle>')
    expect(chatMail?.text).toContain('https://naturklubben.dk/chat')
    expect(chatMail?.html).toContain('Hej &lt;alle&gt;')
    expect(chatMail?.html).toContain('https://naturklubben.dk/chat')
    const adminMail = bodies.find(
      (body) => body.subject === 'Ny besked i Admin-chat',
    )
    expect(adminMail?.text).toContain('https://naturklubben.dk/admin/chat')
    expect(adminMail?.html).toContain('https://naturklubben.dk/admin/chat')
  })

  it('springer assistentens egne beskeder over', async () => {
    vi.useFakeTimers()
    const t = createTestConvex()
    const bot = await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin', true)

    await send(t, bot.userId, { clientId: 'selv', content: 'Jeg svarer her' })
    await send(t, member.userId, { clientId: 'medlem', content: 'Tak' })

    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await chatMailCount(t)).toBe(1)
  })

  it('sender kun omtalemailen, når Grok Bot er nævnt', async () => {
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

    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await mentionMailCount(t)).toBe(2)
    expect(await chatMailCount(t)).toBe(0)
  })

  it('sender for en medie-only besked med vedhæftningspreview', async () => {
    vi.useFakeTimers()
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeJpeg(t)
    await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    const sent = await send(t, member.userId, {
      clientId: 'medie',
      content: '',
      attachments: [{ storageId }],
    })
    const detail = await t.query(internal.assistantChatMail.detail, {
      messageId: sent.messageId,
    })
    expect(detail?.content).toBe('📷 Billede')

    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await chatMailCount(t)).toBe(1)
    expect(await mentionMailCount(t)).toBe(0)
  })

  it('lægger vedhæftningspreview i den sendte mail', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    testEnv().RESEND_API_KEY = 're_test_chat_mail'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeJpeg(t)
    await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    await send(t, member.userId, {
      clientId: 'medie-mail',
      content: '',
      attachments: [{ storageId }],
    })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    const bodies = resendBodies(fetchMock)
    expect(bodies).toHaveLength(1)
    expect(bodies[0]?.subject).toBe('Ny besked i Chat')
    expect(bodies[0]?.text).toContain('📷 Billede')
    expect(bodies[0]?.html).toContain('📷 Billede')
  })

  it('no-op uden Resend-nøgle: mailen tages, men der kaldes ikke ud', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    delete testEnv().RESEND_API_KEY
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')

    await send(t, member.userId, { clientId: 'uden-nogle', content: 'Hej' })
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    expect(await chatMailCount(t)).toBe(1)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sender ikke rigtig mail i preview', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    testEnv().PREVIEW_SEED = '1'
    testEnv().RESEND_API_KEY = 're_test_preview_skal_ikke_bruges'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')

    await send(t, member.userId, { clientId: 'preview', content: 'Hej' })
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    expect(await chatMailCount(t)).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sender ny-besked-mail til ASSISTANT_CHAT_EMAIL når den er sat', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    testEnv().RESEND_API_KEY = 're_test_chat_mail'
    testEnv().ASSISTANT_CHAT_EMAIL = 'chat-inbox@example.com'
    testEnv().ASSISTANT_MENTION_EMAIL = 'mention-inbox@example.com'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')

    await send(t, member.userId, { clientId: 'chat-modtager', content: 'Hej' })
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    const bodies = resendBodies(fetchMock)
    expect(bodies).toHaveLength(1)
    expect(bodies[0]?.to).toEqual(['chat-inbox@example.com'])
    expect(bodies[0]?.subject).toBe('Ny besked i Chat')
  })

  it('falder tilbage til omtalemodtageren uden ASSISTANT_CHAT_EMAIL', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({}),
    }))
    vi.stubGlobal('fetch', fetchMock)
    testEnv().RESEND_API_KEY = 're_test_chat_mail'
    delete testEnv().ASSISTANT_CHAT_EMAIL
    testEnv().ASSISTANT_MENTION_EMAIL = 'mention-inbox@example.com'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')

    await send(t, member.userId, {
      clientId: 'mention-fallback',
      content: 'Hej',
    })
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    const bodies = resendBodies(fetchMock)
    expect(bodies).toHaveLength(1)
    expect(bodies[0]?.to).toEqual(['mention-inbox@example.com'])
  })

  it('sender heller ikke omtalemail i preview', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    testEnv().PREVIEW_SEED = '1'
    testEnv().RESEND_API_KEY = 're_test_preview_skal_ikke_bruges'
    const t = createTestConvex()
    await seedProfile(t, DEFAULT_ASSISTANT_EMAIL, 'Grok Bot', true)
    const member = await seedProfile(t, 'martin@example.com', 'Martin')

    await send(t, member.userId, {
      clientId: 'preview-omtale',
      content: 'Hej Grok Bot',
    })
    await t.finishAllScheduledFunctions(vi.runAllTimers)

    expect(await mentionMailCount(t)).toBe(0)
    expect(await chatMailCount(t)).toBe(0)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
