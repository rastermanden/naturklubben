// @vitest-environment edge-runtime
/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import { createTestConvex, withAuthUser } from '../test/convexTestAuth'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { previewOfChatMessage } from './push'
import { CHAT_UPLOAD_ORPHAN_MS, previewOfChatAttachments } from './chatMedia'

function setup() {
  return createTestConvex()
}

type Test = ReturnType<typeof setup>

async function seedMember(
  t: Test,
  opts: { email: string; fullName: string; isAdmin?: boolean },
) {
  return await t.run(async (ctx) => {
    const userId = await ctx.db.insert('users', { email: opts.email })
    const profileId = await ctx.db.insert('profiles', {
      userId,
      fullName: opts.fullName,
      isAdmin: opts.isAdmin ?? false,
      chatColor: '#16a34a',
      causes: [],
      chatNotificationPreference: 'all',
      featureNotificationsEnabled: true,
      createdAt: 1,
    })
    return { userId, profileId }
  })
}

async function storeFile(
  t: Test,
  content: BlobPart,
  contentType?: string,
): Promise<Id<'_storage'>> {
  return await t.run(async (ctx) => {
    const storageId = await ctx.storage.store(
      new Blob([content], contentType ? { type: contentType } : undefined),
    )
    if (contentType !== undefined) {
      await (
        ctx.db as unknown as {
          patch: (
            id: Id<'_storage'>,
            value: { contentType: string },
          ) => Promise<void>
        }
      ).patch(storageId, { contentType })
    }
    return storageId
  })
}

describe('preview af chatmedie', () => {
  it('bruger billed- og videotekst når beskeden ikke har tekst', () => {
    expect(previewOfChatAttachments([{ kind: 'image' }])).toBe('📷 Billede')
    expect(previewOfChatAttachments([{ kind: 'video' }])).toBe('🎬 Video')
    expect(previewOfChatMessage('', [{ kind: 'image' }])).toBe('📷 Billede')
    expect(
      previewOfChatMessage('', [{ kind: 'image' }, { kind: 'image' }]),
    ).toBe('📷 Billeder')
    expect(previewOfChatMessage('Hej', [{ kind: 'image' }])).toBe('Hej')
    expect(
      previewOfChatAttachments([{ kind: 'image' }, { kind: 'image' }]),
    ).toBe('📷 Billeder')
  })

  it('giver omtale-mail medie-tekst når beskeden ikke har tekst', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const assistantUserId = await t.run(async (ctx) => {
      const userId = await ctx.db.insert('users', {
        email: 'naturklubben-test@agentmail.to',
      })
      await ctx.db.insert('authAccounts', {
        userId,
        provider: 'password',
        providerAccountId: 'naturklubben-test@agentmail.to',
        secret: 'not-a-real-secret',
      })
      return await ctx.db.insert('profiles', {
        userId,
        fullName: 'Grok Bot',
        isAdmin: true,
        chatColor: '#16a34a',
        causes: [],
        chatNotificationPreference: 'all',
        featureNotificationsEnabled: true,
        createdAt: 1,
      })
    })
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeFile(t, 'jpeg-a', 'image/jpeg')
    const storageId2 = await storeFile(t, 'jpeg-b', 'image/jpeg')
    await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId: storageId2,
    })
    const sent = await asMember.mutation(api.chat.sendMessage, {
      clientId: 'mention-medie',
      room: 'general',
      content: '',
      mentions: [assistantUserId],
      attachments: [{ storageId }, { storageId: storageId2 }],
    })
    const detail = await t.query(internal.assistantMentionMail.detail, {
      messageId: sent.messageId,
    })
    expect(detail?.content).toBe('📷 Billeder')
  })
})

describe('chatMedia autorisation og ejerskab', () => {
  it('afviser upload uden login og admin-rum for almindelige medlemmer', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    await expect(
      t.mutation(api.chatMedia.generateUploadUrl, { room: 'general' }),
    ).rejects.toThrow('NOT_A_MEMBER')

    const asMember = await withAuthUser(t, member.userId)
    await expect(
      asMember.mutation(api.chatMedia.generateUploadUrl, { room: 'admin' }),
    ).rejects.toThrow('NOT_ADMIN')
    await expect(
      asMember.mutation(api.chatMedia.generateUploadUrl, { room: 'general' }),
    ).resolves.toMatchObject({ uploadUrl: expect.any(String) })
  })

  it('afviser en fil der ikke er billede eller tilladt video, og sletter den', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeFile(t, 'pdf-bytes', 'application/pdf')
    const result = await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    expect(result).toEqual({
      ok: false,
      error: 'CHAT_UPLOAD_UNSUPPORTED_TYPE',
    })
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull()
  })

  it('lader kun uploaderen sende filen, og kun én gang', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
    })
    const other = await seedMember(t, {
      email: 'anden@example.com',
      fullName: 'Anden',
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const asOther = await withAuthUser(t, other.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    const thumbId = await storeFile(t, 'thumb-bytes', 'image/jpeg')
    const registered = await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
      thumbnailStorageId: thumbId,
      width: 800,
      height: 600,
    })
    expect(registered.ok).toBe(true)

    await expect(
      asOther.mutation(api.chat.sendMessage, {
        clientId: 'stolen',
        room: 'general',
        content: '',
        attachments: [{ storageId }],
      }),
    ).rejects.toThrow('CHAT_ATTACHMENT_NOT_OWNER')

    const sent = await asOwner.mutation(api.chat.sendMessage, {
      clientId: 'media-1',
      room: 'general',
      content: '',
      attachments: [{ storageId }],
    })
    expect(sent.inserted).toBe(true)

    await expect(
      asOwner.mutation(api.chat.sendMessage, {
        clientId: 'media-2',
        room: 'general',
        content: 'igen',
        attachments: [{ storageId }],
      }),
    ).rejects.toThrow('CHAT_ATTACHMENT_ALREADY_USED')

    const history = await asOwner.query(api.chat.history, {
      room: 'general',
      paginationOpts: { numItems: 10, cursor: null },
    })
    const message = history.page.find((row) => row.messageId === sent.messageId)
    expect(message?.content).toBe('')
    expect(message?.attachments).toHaveLength(1)
    expect(message?.attachments[0]?.url).toEqual(expect.any(String))
    expect(message?.attachments[0]?.kind).toBe('image')

    await expect(
      t.query(api.chat.history, {
        room: 'general',
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow('NOT_A_MEMBER')
  })

  it('sletter fillageret når beskeden slettes', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    const sent = await asOwner.mutation(api.chat.sendMessage, {
      clientId: 'slet-mig',
      room: 'general',
      content: '',
      attachments: [{ storageId }],
    })
    await asOwner.mutation(api.chat.softDeleteMessage, {
      messageId: sent.messageId,
    })
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull()
    const history = await asOwner.query(api.chat.history, {
      room: 'general',
      paginationOpts: { numItems: 10, cursor: null },
    })
    expect(history.page[0]?.attachments).toEqual([])
  })

  it('sletter chatfiler når kontoen slettes og anonymiserer beskeden', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
      isAdmin: true,
    })
    await seedMember(t, {
      email: 'anden-admin@example.com',
      fullName: 'Anden admin',
      isAdmin: true,
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    const sent = await asOwner.mutation(api.chat.sendMessage, {
      clientId: 'konto-slet',
      room: 'general',
      content: 'Farvel',
      attachments: [{ storageId }],
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(owner.profileId, { deletionReservedAt: Date.now() })
    })
    await t.mutation(internal.account.completeDeletion, {
      profileId: owner.profileId,
    })
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull()
    const message = await t.run((ctx) => ctx.db.get(sent.messageId))
    expect(message?.authorId).toBeUndefined()
    expect(message?.content).toBe('Farvel')
    expect(message?.attachments).toEqual([])
  })

  it('markerer en medie-only besked som slettet ved kontosletning', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
      isAdmin: true,
    })
    await seedMember(t, {
      email: 'anden-admin@example.com',
      fullName: 'Anden admin',
      isAdmin: true,
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    const sent = await asOwner.mutation(api.chat.sendMessage, {
      clientId: 'konto-medie',
      room: 'general',
      content: '',
      attachments: [{ storageId }],
    })
    await t.run(async (ctx) => {
      await ctx.db.patch(owner.profileId, { deletionReservedAt: Date.now() })
    })
    await t.mutation(internal.account.completeDeletion, {
      profileId: owner.profileId,
    })
    const message = await t.run((ctx) => ctx.db.get(sent.messageId))
    expect(message?.deletedAt).toEqual(expect.any(Number))
    expect(message?.attachments).toEqual([])
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull()
  })

  it('afviser SVG, tomme filer, ugyldige miniaturer og for store billeder', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)

    const svg = await storeFile(t, '<svg></svg>', 'image/svg+xml')
    expect(
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId: svg,
      }),
    ).toEqual({ ok: false, error: 'CHAT_UPLOAD_UNSUPPORTED_TYPE' })
    expect(await t.run((ctx) => ctx.storage.getUrl(svg))).toBeNull()

    const empty = await storeFile(t, '', 'image/jpeg')
    expect(
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId: empty,
      }),
    ).toEqual({ ok: false, error: 'CHAT_UPLOAD_EMPTY' })

    const image = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    const badThumb = await storeFile(t, 'pdf', 'application/pdf')
    expect(
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId: image,
        thumbnailStorageId: badThumb,
      }),
    ).toEqual({ ok: false, error: 'CHAT_THUMBNAIL_INVALID' })
  })

  it('afviser mere end fire vedhæftninger, dubletter og action-beskeder med medie', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)
    const ids: Id<'_storage'>[] = []
    for (let i = 0; i < 5; i += 1) {
      const storageId = await storeFile(t, `jpeg-${i}`, 'image/jpeg')
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId,
      })
      ids.push(storageId)
    }
    await expect(
      asMember.mutation(api.chat.sendMessage, {
        clientId: 'for-mange',
        room: 'general',
        content: '',
        attachments: ids.map((storageId) => ({ storageId })),
      }),
    ).rejects.toThrow('CHAT_TOO_MANY_ATTACHMENTS')

    await expect(
      asMember.mutation(api.chat.sendMessage, {
        clientId: 'dublet',
        room: 'general',
        content: '',
        attachments: [{ storageId: ids[0]! }, { storageId: ids[0]! }],
      }),
    ).rejects.toThrow('CHAT_ATTACHMENT_DUPLICATE')

    await expect(
      asMember.mutation(api.chat.sendMessage, {
        clientId: 'action-medie',
        room: 'general',
        content: 'vinker',
        messageType: 'action',
        attachments: [{ storageId: ids[0]! }],
      }),
    ).rejects.toThrow('CHAT_ATTACHMENT_ACTION_FORBIDDEN')
  })

  it('afviser upload nummer 21 der ikke er sendt', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)
    for (let i = 0; i < 20; i += 1) {
      const storageId = await storeFile(t, `u-${i}`, 'image/jpeg')
      const registered = await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId,
      })
      expect(registered.ok).toBe(true)
    }
    const extra = await storeFile(t, 'extra', 'image/jpeg')
    expect(
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId: extra,
      }),
    ).toEqual({ ok: false, error: 'CHAT_TOO_MANY_UPLOADS' })
  })

  it('afviser en fil fra et andet rum og skjuler admin-medie for almindelige medlemmer', async () => {
    const t = setup()
    const admin = await seedMember(t, {
      email: 'admin@example.com',
      fullName: 'Admin',
      isAdmin: true,
    })
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asAdmin = await withAuthUser(t, admin.userId)
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asAdmin.mutation(api.chatMedia.registerUpload, {
      room: 'admin',
      storageId,
    })
    await expect(
      asAdmin.mutation(api.chat.sendMessage, {
        clientId: 'forkert-rum',
        room: 'general',
        content: '',
        attachments: [{ storageId }],
      }),
    ).rejects.toThrow('CHAT_ATTACHMENT_WRONG_ROOM')

    const sent = await asAdmin.mutation(api.chat.sendMessage, {
      clientId: 'admin-medie',
      room: 'admin',
      content: '',
      attachments: [{ storageId }],
    })
    await expect(
      asMember.query(api.chat.history, {
        room: 'admin',
        paginationOpts: { numItems: 10, cursor: null },
      }),
    ).rejects.toThrow('NOT_ADMIN')
    const history = await asAdmin.query(api.chat.history, {
      room: 'admin',
      paginationOpts: { numItems: 10, cursor: null },
    })
    expect(history.page[0]?.messageId).toBe(sent.messageId)
    expect(history.page[0]?.attachments[0]?.url).toEqual(expect.any(String))
  })

  it('afviser storageIds der allerede ejes af galleriet', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asMember.mutation(api.gallery.createPhoto, { storageId })
    expect(
      await asMember.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId,
      }),
    ).toEqual({ ok: false, error: 'CHAT_UPLOAD_ALREADY_USED' })
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull()
  })

  it('lader ikke galleri, avatar eller lyd slette en chat-ejet fil', async () => {
    const t = setup()
    const member = await seedMember(t, {
      email: 'medlem@example.com',
      fullName: 'Medlem',
    })
    const asMember = await withAuthUser(t, member.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asMember.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })

    await expect(
      asMember.mutation(api.gallery.createPhoto, { storageId }),
    ).rejects.toThrow('PHOTO_UPLOAD_NOT_FOUND')
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull()

    await expect(
      asMember.mutation(api.members.saveAvatar, { storageId }),
    ).rejects.toThrow('AVATAR_UPLOAD_NOT_FOUND')
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull()

    expect(
      await asMember.mutation(api.audio.createClip, {
        storageId,
        title: 'Fugl',
      }),
    ).toEqual({ ok: false, error: 'AUDIO_UPLOAD_NOT_FOUND' })
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull()
  })

  it('rydder en forældreløs upload selv når 50 ældre vedhæftede uploads findes', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const old = Date.now() - CHAT_UPLOAD_ORPHAN_MS - 5000
    for (let i = 0; i < 50; i += 1) {
      const storageId = await storeFile(t, `attached-${i}`, 'image/jpeg')
      await asOwner.mutation(api.chatMedia.registerUpload, {
        room: 'general',
        storageId,
      })
      await asOwner.mutation(api.chat.sendMessage, {
        clientId: `attached-${i}`,
        room: 'general',
        content: '',
        attachments: [{ storageId }],
      })
      await t.run(async (ctx) => {
        const row = await ctx.db
          .query('chatUploads')
          .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
          .unique()
        if (row === null) throw new Error('missing attached upload')
        await ctx.db.patch(row._id, { createdAt: old })
      })
    }
    const orphanId = await storeFile(t, 'orphan', 'image/jpeg')
    await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId: orphanId,
    })
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('chatUploads')
        .withIndex('by_storage_id', (q) => q.eq('storageId', orphanId))
        .unique()
      if (row === null) throw new Error('missing orphan')
      await ctx.db.patch(row._id, { createdAt: old + 1 })
    })
    const result = await t.mutation(internal.chatMedia.cleanupOrphanUploads, {})
    expect(result.deleted).toBe(1)
    expect(await t.run((ctx) => ctx.storage.getUrl(orphanId))).toBeNull()
  })

  it('rydder uploads der aldrig blev sendt', async () => {
    const t = setup()
    const owner = await seedMember(t, {
      email: 'ejer@example.com',
      fullName: 'Ejer',
    })
    const asOwner = await withAuthUser(t, owner.userId)
    const storageId = await storeFile(t, 'jpeg-bytes', 'image/jpeg')
    await asOwner.mutation(api.chatMedia.registerUpload, {
      room: 'general',
      storageId,
    })
    await t.run(async (ctx) => {
      const row = await ctx.db
        .query('chatUploads')
        .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
        .unique()
      if (row === null) throw new Error('missing upload')
      await ctx.db.patch(row._id, {
        createdAt: Date.now() - CHAT_UPLOAD_ORPHAN_MS - 1000,
      })
    })
    const result = await t.mutation(internal.chatMedia.cleanupOrphanUploads, {})
    expect(result.deleted).toBe(1)
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull()
  })
})
