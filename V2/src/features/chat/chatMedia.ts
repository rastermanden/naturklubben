import type { Id } from '../../../convex/_generated/dataModel'
import {
  detectGalleryMediaKind,
  GALLERY_ACCEPT,
  isOversizeGalleryVideo,
  MAX_VIDEO_BYTES,
  validateGalleryFile,
} from '../gallery/galleryMedia'
import { loadVideoCompressor } from '../gallery/videoCompressionLoader'
import { isVideoCompressionError } from '../gallery/videoCompressionError'
import {
  PHOTO_MAX_EDGE,
  THUMB_MAX_EDGE,
  resizePhotoFile,
} from '../gallery/resizePhoto'
import { captureVideoThumbnail } from '../gallery/videoThumbnail'

export { GALLERY_ACCEPT }

export const MAX_CHAT_ATTACHMENTS = 4

export const CHAT_MEDIA_OFFLINE =
  'Billeder og videoer kan først sendes, når du er online igen.'

export type ChatMediaKind = 'image' | 'video'

export interface PreparedChatMedia {
  kind: ChatMediaKind
  blob: Blob
  mimeType: string
  thumbnail: Blob | null
  width: number
  height: number
  previewUrl: string
}

export function chatAttachmentPreview(
  attachments: ReadonlyArray<{ kind: ChatMediaKind }> | undefined,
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

export function validateChatFiles(
  files: ReadonlyArray<Pick<File, 'name' | 'type' | 'size'>>,
  alreadyPicked: number,
): string | null {
  if (alreadyPicked + files.length > MAX_CHAT_ATTACHMENTS) {
    return `Du kan højst sende ${MAX_CHAT_ATTACHMENTS} filer i én besked.`
  }
  for (const file of files) {
    if (isOversizeGalleryVideo(file)) continue
    const error = validateGalleryFile(file)
    if (error !== null) return error
  }
  return null
}

export async function prepareChatMedia(file: File): Promise<PreparedChatMedia> {
  const detected = detectGalleryMediaKind(file)
  if (detected === null) {
    throw new Error(
      `${file.name} kan ikke lægges op. Brug et billede eller en video (mp4, webm eller mov).`,
    )
  }

  if (detected.kind === 'video') {
    let videoFile = file
    if (isOversizeGalleryVideo(file) || file.size > MAX_VIDEO_BYTES) {
      try {
        const { compressVideoFile } = await loadVideoCompressor()
        const compressed = await compressVideoFile(file)
        videoFile = compressed.file
      } catch (caught) {
        if (isVideoCompressionError(caught)) throw caught
        throw new Error(
          `${file.name} kunne ikke komprimeres. Prøv en kortere video.`,
        )
      }
    }
    if (videoFile.size > MAX_VIDEO_BYTES) {
      throw new Error(
        `${file.name} er stadig over 50 MB efter komprimering. Prøv et kortere klip.`,
      )
    }
    const thumb = await captureVideoThumbnail(videoFile)
    return {
      kind: 'video',
      blob: videoFile,
      mimeType:
        detectGalleryMediaKind(videoFile)?.mimeType ?? detected.mimeType,
      thumbnail: thumb?.blob ?? null,
      width: thumb?.width ?? 0,
      height: thumb?.height ?? 0,
      previewUrl: URL.createObjectURL(thumb?.blob ?? videoFile),
    }
  }

  const imageSource =
    file.type.trim() !== ''
      ? file
      : new Blob([file], { type: detected.mimeType })
  const display = await resizePhotoFile(imageSource, PHOTO_MAX_EDGE)
  const thumb = await resizePhotoFile(imageSource, THUMB_MAX_EDGE)
  return {
    kind: 'image',
    blob: display.blob,
    mimeType: display.blob.type || 'image/jpeg',
    thumbnail: thumb.blob,
    width: display.width,
    height: display.height,
    previewUrl: URL.createObjectURL(thumb.blob),
  }
}

export function chatMediaErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const code =
    typeof error === 'object' &&
    error !== null &&
    'data' in error &&
    typeof (error as { data?: unknown }).data === 'string'
      ? (error as { data: string }).data
      : error instanceof Error
        ? error.message
        : null
  switch (code) {
    case 'CHAT_UPLOAD_NOT_FOUND':
    case 'CHAT_ATTACHMENT_NOT_FOUND':
      return 'Filen kunne ikke gemmes. Prøv igen.'
    case 'CHAT_UPLOAD_UNSUPPORTED_TYPE':
      return 'Filen kan ikke sendes. Brug et billede eller en video (mp4, webm eller mov).'
    case 'CHAT_UPLOAD_EMPTY':
      return 'Filen er tom.'
    case 'CHAT_IMAGE_TOO_LARGE':
      return 'Billedet er for stort. Maksimum er 15 MB.'
    case 'CHAT_VIDEO_TOO_LARGE':
      return 'Videoen er for stor. Maksimum er 50 MB.'
    case 'CHAT_THUMBNAIL_INVALID':
      return 'Miniaturen kunne ikke gemmes. Prøv igen.'
    case 'CHAT_UPLOAD_ALREADY_USED':
    case 'CHAT_ATTACHMENT_ALREADY_USED':
      return 'Filen er allerede brugt. Vælg den igen.'
    case 'CHAT_TOO_MANY_UPLOADS':
    case 'CHAT_TOO_MANY_ATTACHMENTS':
      return `Du kan højst sende ${MAX_CHAT_ATTACHMENTS} filer i én besked.`
    case 'CHAT_ATTACHMENT_NOT_OWNER':
      return 'Du kan kun sende filer, du selv har lagt op.'
    case 'CHAT_ATTACHMENT_WRONG_ROOM':
      return 'Filen hører til et andet rum.'
    case 'NOT_ADMIN':
      return 'Kun administratorer kan skrive i admin-chatten.'
    case 'NOT_A_MEMBER':
      return 'Du skal være logget ind som medlem.'
    default:
      if (error instanceof Error && error.message.trim()) return error.message
      return fallback
  }
}

export async function postChatFile(
  generateUploadUrl: () => Promise<{ uploadUrl: string }>,
  blob: Blob,
  contentType: string,
  onProgress?: (ratio: number) => void,
): Promise<Id<'_storage'>> {
  const { uploadUrl } = await generateUploadUrl()
  const storageId = await new Promise<Id<'_storage'>>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', uploadUrl)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(event.loaded / event.total)
      }
    }
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error('CHAT_UPLOAD_NOT_FOUND'))
        return
      }
      try {
        const payload = JSON.parse(xhr.responseText) as {
          storageId?: Id<'_storage'>
        }
        if (!payload.storageId) {
          reject(new Error('CHAT_UPLOAD_NOT_FOUND'))
          return
        }
        resolve(payload.storageId)
      } catch {
        reject(new Error('CHAT_UPLOAD_NOT_FOUND'))
      }
    }
    xhr.onerror = () => reject(new Error('Failed to fetch'))
    xhr.send(blob)
  })
  onProgress?.(1)
  return storageId
}
