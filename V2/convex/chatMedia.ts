import { ConvexError, v } from 'convex/values'
import type { Infer } from 'convex/values'
import { internalMutation, mutation } from './_generated/server'
import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Doc, Id } from './_generated/dataModel'
import { requireWritableProfile } from './authz'
import { chatAttachmentKind, chatRooms } from './tables/chat'
import { MAX_FILE_SIZE, MAX_VIDEO_BYTES, normalizeVideoMime } from './gallery'

/**
 * Chatvedhæftninger: upload-URL, registrering, validering og oprydning.
 *
 * Fillageret følger galleriet: `generateUploadUrl` giver en engangs-URL,
 * klienten POSTer filen, og serveren læser størrelse og MIME fra `_storage`.
 * URL'er udleveres kun fra queries, der allerede har krævet medlemskab.
 */

export const MAX_CHAT_ATTACHMENTS = 4
export const CHAT_UPLOAD_ORPHAN_MS = 24 * 60 * 60 * 1000
const MAX_UNCLAIMED_UPLOADS = 20
const ORPHAN_BATCH = 50

type ChatRoom = Infer<typeof chatRooms>
type ChatAttachmentKind = Infer<typeof chatAttachmentKind>

export type ChatAttachmentInput = {
  storageId: Id<'_storage'>
}

export type StoredChatAttachment = {
  kind: ChatAttachmentKind
  storageId: Id<'_storage'>
  thumbnailStorageId?: Id<'_storage'>
  mimeType: string
  width?: number
  height?: number
}

export type ChatAttachmentView = {
  kind: ChatAttachmentKind
  url: string | null
  thumbnailUrl: string | null
  mimeType: string
  width: number | null
  height: number | null
}

export type RegisterChatUploadError =
  | 'CHAT_UPLOAD_NOT_FOUND'
  | 'CHAT_UPLOAD_UNSUPPORTED_TYPE'
  | 'CHAT_UPLOAD_EMPTY'
  | 'CHAT_IMAGE_TOO_LARGE'
  | 'CHAT_VIDEO_TOO_LARGE'
  | 'CHAT_THUMBNAIL_INVALID'
  | 'CHAT_UPLOAD_ALREADY_USED'
  | 'CHAT_TOO_MANY_UPLOADS'

function requireRoomAccess(profile: Doc<'profiles'>, room: ChatRoom) {
  if (room === 'admin' && !profile.isAdmin) {
    throw new ConvexError('NOT_ADMIN')
  }
}

export function previewOfChatAttachments(
  attachments: ReadonlyArray<{ kind: ChatAttachmentKind }> | undefined,
): string {
  if (attachments === undefined || attachments.length === 0) return ''
  const images = attachments.filter((item) => item.kind === 'image').length
  const videos = attachments.filter((item) => item.kind === 'video').length
  if (videos > 0 && images === 0) {
    return videos === 1 ? '🎬 Video' : '🎬 Videoer'
  }
  if (images > 0 && videos === 0) {
    return images === 1 ? '📷 Billede' : '📷 Billeder'
  }
  return '📷 Billede og video'
}

export function previewOfChatContent(
  content: string,
  attachments: ReadonlyArray<{ kind: ChatAttachmentKind }> | undefined,
): string {
  const trimmed = content.trim()
  if (trimmed.length > 0) return content
  return previewOfChatAttachments(attachments)
}

async function storageOwnedOutsideChat(
  ctx: MutationCtx,
  storageId: Id<'_storage'>,
): Promise<boolean> {
  const byPhoto = await ctx.db
    .query('photos')
    .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
    .first()
  if (byPhoto !== null) return true
  const byOptimized = await ctx.db
    .query('photos')
    .withIndex('by_optimized_storage_id', (q) =>
      q.eq('optimizedStorageId', storageId),
    )
    .first()
  if (byOptimized !== null) return true
  const byThumb = await ctx.db
    .query('photos')
    .withIndex('by_thumbnail_storage_id', (q) =>
      q.eq('thumbnailStorageId', storageId),
    )
    .first()
  if (byThumb !== null) return true
  const byAudio = await ctx.db
    .query('audioClips')
    .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
    .first()
  if (byAudio !== null) return true
  const byAvatar = await ctx.db
    .query('profiles')
    .withIndex('by_avatar_storage_id', (q) =>
      q.eq('avatarStorageId', storageId),
    )
    .first()
  if (byAvatar !== null) return true
  const byBadgeImage = await ctx.db
    .query('badges')
    .withIndex('by_image_storage_id', (q) => q.eq('imageStorageId', storageId))
    .first()
  if (byBadgeImage !== null) return true
  const byBadgePrint = await ctx.db
    .query('badges')
    .withIndex('by_print_storage_id', (q) => q.eq('printStorageId', storageId))
    .first()
  return byBadgePrint !== null
}

export async function isChatStorageOwned(
  ctx: MutationCtx | QueryCtx,
  storageId: Id<'_storage'>,
): Promise<boolean> {
  const byStorage = await ctx.db
    .query('chatUploads')
    .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
    .first()
  if (byStorage !== null) return true
  const byThumb = await ctx.db
    .query('chatUploads')
    .withIndex('by_thumbnail_storage_id', (q) =>
      q.eq('thumbnailStorageId', storageId),
    )
    .first()
  return byThumb !== null
}

async function deleteStorageIfPresent(
  ctx: MutationCtx,
  storageId: Id<'_storage'> | undefined,
) {
  if (storageId === undefined) return
  const meta = await ctx.db.system.get(storageId)
  if (meta !== null) {
    await ctx.storage.delete(storageId)
  }
}

async function deleteUnownedChatFiles(
  ctx: MutationCtx,
  ids: Array<Id<'_storage'> | undefined>,
) {
  const seen = new Set<Id<'_storage'>>()
  for (const id of ids) {
    if (id === undefined || seen.has(id)) continue
    seen.add(id)
    if (await isChatStorageOwned(ctx, id)) continue
    if (await storageOwnedOutsideChat(ctx, id)) continue
    await deleteStorageIfPresent(ctx, id)
  }
}

function imageMime(contentType: string | undefined): string | null {
  if (!contentType) return null
  const base = contentType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  return base.startsWith('image/') ? base : null
}

async function validateThumbnail(
  ctx: MutationCtx,
  thumbnailStorageId: Id<'_storage'>,
): Promise<RegisterChatUploadError | null> {
  const thumb = await ctx.db.system.get(thumbnailStorageId)
  if (thumb === null) return 'CHAT_UPLOAD_NOT_FOUND'
  if (imageMime(thumb.contentType) === null) return 'CHAT_THUMBNAIL_INVALID'
  if (thumb.size <= 0) return 'CHAT_THUMBNAIL_INVALID'
  if (thumb.size > MAX_FILE_SIZE) return 'CHAT_THUMBNAIL_INVALID'
  return null
}

/**
 * Kræver: skrivbart medlem og adgang til rummet.
 */
export const generateUploadUrl = mutation({
  args: { room: chatRooms },
  handler: async (ctx, args) => {
    const profile = await requireWritableProfile(ctx)
    requireRoomAccess(profile, args.room)
    return { uploadUrl: await ctx.storage.generateUploadUrl() }
  },
})

/**
 * Registrerer en uploadet fil som ejet af kalderen.
 *
 * Valideringsfejl returneres som `{ ok: false }`, så `ctx.storage.delete`
 * ikke rulles tilbage sammen med en kastet fejl.
 */
export const registerUpload = mutation({
  args: {
    room: chatRooms,
    storageId: v.id('_storage'),
    thumbnailStorageId: v.optional(v.id('_storage')),
    width: v.optional(v.number()),
    height: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<
    | { ok: true; storageId: Id<'_storage'> }
    | { ok: false; error: RegisterChatUploadError }
  > => {
    const profile = await requireWritableProfile(ctx)
    requireRoomAccess(profile, args.room)

    const existing = await ctx.db
      .query('chatUploads')
      .withIndex('by_storage_id', (q) => q.eq('storageId', args.storageId))
      .unique()
    if (existing !== null) {
      if (
        existing.uploaderId === profile._id &&
        existing.messageId === undefined &&
        existing.room === args.room
      ) {
        return { ok: true, storageId: existing.storageId }
      }
      await deleteUnownedChatFiles(ctx, [args.thumbnailStorageId])
      return { ok: false, error: 'CHAT_UPLOAD_ALREADY_USED' }
    }

    if (
      (await isChatStorageOwned(ctx, args.storageId)) ||
      (await storageOwnedOutsideChat(ctx, args.storageId))
    ) {
      await deleteUnownedChatFiles(ctx, [args.thumbnailStorageId])
      return { ok: false, error: 'CHAT_UPLOAD_ALREADY_USED' }
    }

    if (
      args.thumbnailStorageId !== undefined &&
      (args.thumbnailStorageId === args.storageId ||
        (await isChatStorageOwned(ctx, args.thumbnailStorageId)) ||
        (await storageOwnedOutsideChat(ctx, args.thumbnailStorageId)))
    ) {
      await deleteUnownedChatFiles(ctx, [args.storageId])
      return { ok: false, error: 'CHAT_THUMBNAIL_INVALID' }
    }

    const unclaimed = await ctx.db
      .query('chatUploads')
      .withIndex('by_uploader', (q) => q.eq('uploaderId', profile._id))
      .collect()
    if (
      unclaimed.filter((row) => row.messageId === undefined).length >=
      MAX_UNCLAIMED_UPLOADS
    ) {
      await deleteUnownedChatFiles(ctx, [
        args.storageId,
        args.thumbnailStorageId,
      ])
      return { ok: false, error: 'CHAT_TOO_MANY_UPLOADS' }
    }

    const metadata = await ctx.db.system.get(args.storageId)
    if (metadata === null) {
      await deleteUnownedChatFiles(ctx, [args.thumbnailStorageId])
      return { ok: false, error: 'CHAT_UPLOAD_NOT_FOUND' }
    }
    if (metadata.size <= 0) {
      await deleteUnownedChatFiles(ctx, [
        args.storageId,
        args.thumbnailStorageId,
      ])
      return { ok: false, error: 'CHAT_UPLOAD_EMPTY' }
    }

    const image = imageMime(metadata.contentType)
    const video = normalizeVideoMime(metadata.contentType)
    if (image === null && video === null) {
      await deleteUnownedChatFiles(ctx, [
        args.storageId,
        args.thumbnailStorageId,
      ])
      return { ok: false, error: 'CHAT_UPLOAD_UNSUPPORTED_TYPE' }
    }

    const kind: ChatAttachmentKind = image !== null ? 'image' : 'video'
    const mimeType = image ?? video ?? 'application/octet-stream'
    if (kind === 'image' && metadata.size > MAX_FILE_SIZE) {
      await deleteUnownedChatFiles(ctx, [
        args.storageId,
        args.thumbnailStorageId,
      ])
      return { ok: false, error: 'CHAT_IMAGE_TOO_LARGE' }
    }
    if (kind === 'video' && metadata.size > MAX_VIDEO_BYTES) {
      await deleteUnownedChatFiles(ctx, [
        args.storageId,
        args.thumbnailStorageId,
      ])
      return { ok: false, error: 'CHAT_VIDEO_TOO_LARGE' }
    }

    if (args.thumbnailStorageId !== undefined) {
      const thumbError = await validateThumbnail(ctx, args.thumbnailStorageId)
      if (thumbError !== null) {
        await deleteUnownedChatFiles(ctx, [
          args.storageId,
          args.thumbnailStorageId,
        ])
        return { ok: false, error: thumbError }
      }
    }

    await ctx.db.insert('chatUploads', {
      storageId: args.storageId,
      thumbnailStorageId: args.thumbnailStorageId,
      uploaderId: profile._id,
      room: args.room,
      kind,
      mimeType,
      width: args.width,
      height: args.height,
      createdAt: Date.now(),
    })

    return { ok: true, storageId: args.storageId }
  },
})

export async function claimChatAttachments(
  ctx: MutationCtx,
  args: {
    profileId: Id<'profiles'>
    room: ChatRoom
    attachments: ChatAttachmentInput[]
  },
): Promise<StoredChatAttachment[]> {
  if (args.attachments.length === 0) return []
  if (args.attachments.length > MAX_CHAT_ATTACHMENTS) {
    throw new ConvexError('CHAT_TOO_MANY_ATTACHMENTS')
  }

  const seen = new Set<string>()
  const claimed: StoredChatAttachment[] = []

  for (const item of args.attachments) {
    if (seen.has(item.storageId)) {
      throw new ConvexError('CHAT_ATTACHMENT_DUPLICATE')
    }
    seen.add(item.storageId)

    const upload = await ctx.db
      .query('chatUploads')
      .withIndex('by_storage_id', (q) => q.eq('storageId', item.storageId))
      .unique()
    if (upload === null) {
      throw new ConvexError('CHAT_ATTACHMENT_NOT_FOUND')
    }
    if (upload.uploaderId !== args.profileId) {
      throw new ConvexError('CHAT_ATTACHMENT_NOT_OWNER')
    }
    if (upload.room !== args.room) {
      throw new ConvexError('CHAT_ATTACHMENT_WRONG_ROOM')
    }
    if (upload.messageId !== undefined) {
      throw new ConvexError('CHAT_ATTACHMENT_ALREADY_USED')
    }

    const metadata = await ctx.db.system.get(upload.storageId)
    if (metadata === null) {
      throw new ConvexError('CHAT_ATTACHMENT_NOT_FOUND')
    }
    if (metadata.size <= 0) {
      throw new ConvexError('CHAT_UPLOAD_EMPTY')
    }
    if (upload.kind === 'image') {
      if (imageMime(metadata.contentType) === null) {
        throw new ConvexError('CHAT_UPLOAD_UNSUPPORTED_TYPE')
      }
      if (metadata.size > MAX_FILE_SIZE) {
        throw new ConvexError('CHAT_IMAGE_TOO_LARGE')
      }
    } else {
      if (normalizeVideoMime(metadata.contentType) === null) {
        throw new ConvexError('CHAT_UPLOAD_UNSUPPORTED_TYPE')
      }
      if (metadata.size > MAX_VIDEO_BYTES) {
        throw new ConvexError('CHAT_VIDEO_TOO_LARGE')
      }
    }

    claimed.push({
      kind: upload.kind,
      storageId: upload.storageId,
      thumbnailStorageId: upload.thumbnailStorageId,
      mimeType: upload.mimeType,
      width: upload.width,
      height: upload.height,
    })
  }

  return claimed
}

export async function markChatUploadsClaimed(
  ctx: MutationCtx,
  messageId: Id<'messages'>,
  attachments: StoredChatAttachment[],
) {
  for (const attachment of attachments) {
    const upload = await ctx.db
      .query('chatUploads')
      .withIndex('by_storage_id', (q) =>
        q.eq('storageId', attachment.storageId),
      )
      .unique()
    if (upload !== null) {
      await ctx.db.patch(upload._id, { messageId })
    }
  }
}

export async function attachmentViews(
  ctx: QueryCtx,
  message: Doc<'messages'>,
): Promise<ChatAttachmentView[]> {
  if (message.deletedAt !== undefined) return []
  const attachments = message.attachments ?? []
  const views: ChatAttachmentView[] = []
  for (const attachment of attachments) {
    views.push({
      kind: attachment.kind,
      url: await ctx.storage.getUrl(attachment.storageId),
      thumbnailUrl:
        attachment.thumbnailStorageId === undefined
          ? null
          : await ctx.storage.getUrl(attachment.thumbnailStorageId),
      mimeType: attachment.mimeType,
      width: attachment.width ?? null,
      height: attachment.height ?? null,
    })
  }
  return views
}

export async function deleteMessageAttachments(
  ctx: MutationCtx,
  message: Doc<'messages'>,
) {
  const uploads = await ctx.db
    .query('chatUploads')
    .withIndex('by_message', (q) => q.eq('messageId', message._id))
    .collect()
  for (const upload of uploads) {
    await deleteStorageIfPresent(ctx, upload.storageId)
    await deleteStorageIfPresent(ctx, upload.thumbnailStorageId)
    await ctx.db.delete(upload._id)
  }

  for (const attachment of message.attachments ?? []) {
    await deleteStorageIfPresent(ctx, attachment.storageId)
    await deleteStorageIfPresent(ctx, attachment.thumbnailStorageId)
  }
}

export async function clearMemberChatMedia(
  ctx: MutationCtx,
  profileId: Id<'profiles'>,
) {
  const uploads = await ctx.db
    .query('chatUploads')
    .withIndex('by_uploader', (q) => q.eq('uploaderId', profileId))
    .collect()
  for (const upload of uploads) {
    if (upload.messageId !== undefined) {
      const message = await ctx.db.get(upload.messageId)
      if (message !== null) {
        await ctx.db.patch(message._id, { attachments: [] })
      }
    }
    await deleteStorageIfPresent(ctx, upload.storageId)
    await deleteStorageIfPresent(ctx, upload.thumbnailStorageId)
    await ctx.db.delete(upload._id)
  }
}

/**
 * Sletter uploads, der aldrig blev sendt. Kører som cron.
 */
export const cleanupOrphanUploads = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cutoff = Date.now() - CHAT_UPLOAD_ORPHAN_MS
    const stale = await ctx.db
      .query('chatUploads')
      .withIndex('by_created_at', (q) => q.lt('createdAt', cutoff))
      .take(ORPHAN_BATCH)

    let deleted = 0
    for (const upload of stale) {
      if (upload.messageId !== undefined) continue
      await deleteStorageIfPresent(ctx, upload.storageId)
      await deleteStorageIfPresent(ctx, upload.thumbnailStorageId)
      await ctx.db.delete(upload._id)
      deleted += 1
    }
    return { deleted }
  },
})
