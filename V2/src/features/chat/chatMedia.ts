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

const ALLOWED_CHAT_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
])

const ALLOWED_CHAT_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.heic',
  '.heif',
  '.avif',
])

export interface PreparedChatMedia {
  kind: ChatMediaKind
  blob: Blob
  mimeType: string
  thumbnail: Blob | null
  width: number
  height: number
  previewUrl: string
  audioDropped: boolean
}

export interface PrepareChatMediaOptions {
  signal?: AbortSignal
  onProgress?: (progress: {
    phase: 'preparing' | 'compressing' | 'paused'
    progress: number | null
  }) => void
}

function fileExtension(name: string): string {
  const trimmed = name.trim().toLowerCase()
  const dot = trimmed.lastIndexOf('.')
  return dot >= 0 ? trimmed.slice(dot) : ''
}

export function isAllowedChatImage(file: Pick<File, 'name' | 'type'>): boolean {
  const mime = file.type.split(';', 1)[0]?.trim().toLowerCase() ?? ''
  if (mime !== '') return ALLOWED_CHAT_IMAGE_MIMES.has(mime)
  return ALLOWED_CHAT_IMAGE_EXTENSIONS.has(fileExtension(file.name))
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
    const detected = detectGalleryMediaKind(file)
    if (detected?.kind === 'image' && !isAllowedChatImage(file)) {
      return `${file.name} kan ikke sendes. Brug jpeg, png, webp, gif, heic eller avif.`
    }
    const error = validateGalleryFile(file)
    if (error !== null) return error
  }
  return null
}

export async function prepareChatMedia(
  file: File,
  options?: PrepareChatMediaOptions,
): Promise<PreparedChatMedia> {
  const detected = detectGalleryMediaKind(file)
  if (detected === null) {
    throw new Error(
      `${file.name} kan ikke lægges op. Brug et billede eller en video (mp4, webm eller mov).`,
    )
  }

  if (detected.kind === 'video') {
    let videoFile = file
    let audioDropped = false
    if (isOversizeGalleryVideo(file) || file.size > MAX_VIDEO_BYTES) {
      try {
        const { compressVideoFile } = await loadVideoCompressor()
        const compressed = await compressVideoFile(file, {
          signal: options?.signal,
          onProgress: options?.onProgress,
        })
        videoFile = compressed.file
        audioDropped = !compressed.audioIncluded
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
      width: finiteDimension(thumb?.width),
      height: finiteDimension(thumb?.height),
      previewUrl: URL.createObjectURL(thumb?.blob ?? videoFile),
      audioDropped,
    }
  }

  if (!isAllowedChatImage(file) && file.type.trim() !== '') {
    throw new Error(
      `${file.name} kan ikke sendes. Brug jpeg, png, webp, gif, heic eller avif.`,
    )
  }

  const imageSource =
    file.type.trim() !== ''
      ? file
      : new Blob([file], { type: detected.mimeType })
  try {
    const display = await resizePhotoFile(imageSource, PHOTO_MAX_EDGE)
    const thumb = await resizePhotoFile(imageSource, THUMB_MAX_EDGE)
    return {
      kind: 'image',
      blob: display.blob,
      mimeType: display.blob.type || 'image/jpeg',
      thumbnail: thumb.blob,
      width: finiteDimension(display.width),
      height: finiteDimension(display.height),
      previewUrl: URL.createObjectURL(thumb.blob),
      audioDropped: false,
    }
  } catch (caught) {
    throw new Error(
      chatMediaErrorMessage(
        caught,
        `${file.name} kunne ikke læses. Prøv et jpeg- eller png-billede.`,
      ),
    )
  }
}

function finiteDimension(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value)
    : 0
}

export function chatMediaErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const raw =
    typeof error === 'string'
      ? error
      : typeof error === 'object' &&
          error !== null &&
          'data' in error &&
          typeof (error as { data?: unknown }).data === 'string'
        ? (error as { data: string }).data
        : error instanceof Error
          ? error.message
          : null
  const knownCodes = [
    'CHAT_UPLOAD_NOT_FOUND',
    'CHAT_ATTACHMENT_NOT_FOUND',
    'CHAT_UPLOAD_UNSUPPORTED_TYPE',
    'CHAT_UPLOAD_EMPTY',
    'CHAT_IMAGE_TOO_LARGE',
    'CHAT_VIDEO_TOO_LARGE',
    'CHAT_THUMBNAIL_INVALID',
    'CHAT_UPLOAD_ALREADY_USED',
    'CHAT_ATTACHMENT_ALREADY_USED',
    'CHAT_TOO_MANY_UPLOADS',
    'CHAT_TOO_MANY_ATTACHMENTS',
    'CHAT_ATTACHMENT_NOT_OWNER',
    'CHAT_ATTACHMENT_WRONG_ROOM',
    'CHAT_ATTACHMENT_DUPLICATE',
    'CHAT_ATTACHMENT_ACTION_FORBIDDEN',
    'MESSAGE_SEND_INVALID_CONTENT',
    'NOT_ADMIN',
    'NOT_A_MEMBER',
    'PHOTO_NOT_AN_IMAGE',
    'PHOTO_TOO_LARGE',
    'PHOTO_ENCODE',
    'PHOTO_DIMENSIONS',
  ]
  const code =
    raw === null
      ? null
      : (knownCodes.find((known) => raw === known || raw.includes(known)) ??
        raw)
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
    case 'PHOTO_NOT_AN_IMAGE':
      return 'Filen er ikke et billede, som telefonen kan læse. Prøv jpeg eller png.'
    case 'PHOTO_TOO_LARGE':
      return 'Billedet er for stort. Maksimum er 15 MB.'
    case 'PHOTO_ENCODE':
    case 'PHOTO_DIMENSIONS':
      return 'Billedet kunne ikke skaleres. Prøv et andet billede.'
    case 'CHAT_ATTACHMENT_DUPLICATE':
      return 'Den samme fil kan ikke sendes to gange i én besked.'
    case 'CHAT_ATTACHMENT_ACTION_FORBIDDEN':
      return 'Handlingsbeskeder kan ikke have billeder eller video.'
    case 'MESSAGE_SEND_INVALID_CONTENT':
      return 'Beskeden kunne ikke sendes. Skriv tekst eller vedhæft en fil.'
    default:
      if (typeof code === 'string' && /failed to fetch|network/i.test(code)) {
        return 'Forbindelsen fejlede. Prøv igen.'
      }
      if (
        error instanceof Error &&
        error.message.trim() &&
        !/^[A-Z0-9_]+$/.test(error.message) &&
        !/failed to fetch/i.test(error.message)
      ) {
        return error.message
      }
      if (error instanceof Error && /failed to fetch/i.test(error.message)) {
        return 'Forbindelsen fejlede. Prøv igen.'
      }
      return fallback
  }
}

export async function postChatFile(
  generateUploadUrl: () => Promise<{ uploadUrl: string }>,
  blob: Blob,
  contentType: string,
  onProgress?: (ratio: number) => void,
  signal?: AbortSignal,
): Promise<Id<'_storage'>> {
  if (signal?.aborted) {
    throw new Error('Upload blev annulleret.')
  }
  const { uploadUrl } = await generateUploadUrl()
  const storageId = await new Promise<Id<'_storage'>>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const onAbort = () => {
      xhr.abort()
      reject(new Error('Upload blev annulleret.'))
    }
    signal?.addEventListener('abort', onAbort)
    xhr.open('POST', uploadUrl)
    xhr.setRequestHeader('Content-Type', contentType)
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(event.loaded / event.total)
      }
    }
    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort)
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
    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort)
      reject(new Error('Failed to fetch'))
    }
    xhr.onabort = () => {
      signal?.removeEventListener('abort', onAbort)
      reject(new Error('Upload blev annulleret.'))
    }
    xhr.send(blob)
  })
  onProgress?.(1)
  return storageId
}
