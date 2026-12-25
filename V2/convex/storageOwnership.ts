import type { MutationCtx, QueryCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'

type Ctx = MutationCtx | QueryCtx

/**
 * Om fillager-id'et allerede hører til en række i appen.
 *
 * Bruges før en afvist upload slettes, så galleri, avatar og lyd ikke kan
 * slette en fil, chatten eller et andet domæne allerede ejer.
 */
export async function isStorageClaimed(
  ctx: Ctx,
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
  if (byBadgePrint !== null) return true
  const byChat = await ctx.db
    .query('chatUploads')
    .withIndex('by_storage_id', (q) => q.eq('storageId', storageId))
    .first()
  if (byChat !== null) return true
  const byChatThumb = await ctx.db
    .query('chatUploads')
    .withIndex('by_thumbnail_storage_id', (q) =>
      q.eq('thumbnailStorageId', storageId),
    )
    .first()
  return byChatThumb !== null
}

/** Sletter kun filer, ingen tabel peger på. */
export async function deleteStorageIfUnclaimed(
  ctx: MutationCtx,
  storageId: Id<'_storage'> | undefined,
) {
  if (storageId === undefined) return
  if (await isStorageClaimed(ctx, storageId)) return
  const meta = await ctx.db.system.get(storageId)
  if (meta !== null) {
    await ctx.storage.delete(storageId)
  }
}
