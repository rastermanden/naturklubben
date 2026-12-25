import { useState } from 'react'
import { ChatMediaLightbox, type ChatLightboxItem } from './ChatMediaLightbox'

export interface MessageAttachmentView {
  kind: 'image' | 'video'
  url: string | null
  thumbnailUrl: string | null
  mimeType: string
  width: number | null
  height: number | null
}

function aspectRatio(attachment: MessageAttachmentView): string {
  if (
    attachment.width !== null &&
    attachment.height !== null &&
    Number.isFinite(attachment.width) &&
    Number.isFinite(attachment.height) &&
    attachment.width > 0 &&
    attachment.height > 0
  ) {
    return `${attachment.width} / ${attachment.height}`
  }
  return '4 / 3'
}

export function MessageAttachments({
  attachments,
}: {
  attachments: readonly MessageAttachmentView[]
}) {
  const [openIndex, setOpenIndex] = useState<number | null>(null)
  if (attachments.length === 0) return null

  const lightboxItems: ChatLightboxItem[] = attachments.map((attachment) => ({
    kind: attachment.kind,
    url: attachment.url,
    thumbnailUrl: attachment.thumbnailUrl,
    width: attachment.width,
    height: attachment.height,
  }))

  return (
    <>
      <ul
        className={`mt-2 grid gap-1 ${
          attachments.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
        }`}
      >
        {attachments.map((attachment, index) => {
          const ratio = aspectRatio(attachment)
          if (attachment.kind === 'video') {
            return (
              <li key={`${attachment.url ?? 'video'}-${index}`}>
                {attachment.url ? (
                  <video
                    src={attachment.url}
                    poster={attachment.thumbnailUrl ?? undefined}
                    controls
                    playsInline
                    preload="metadata"
                    width={attachment.width ?? undefined}
                    height={attachment.height ?? undefined}
                    className="max-h-96 w-full rounded-lg bg-black"
                    style={{ aspectRatio: ratio }}
                  />
                ) : (
                  <p className="text-sm italic opacity-75">
                    Videoen kan ikke vises.
                  </p>
                )}
              </li>
            )
          }

          const thumb = attachment.thumbnailUrl ?? attachment.url
          return (
            <li key={`${attachment.url ?? 'image'}-${index}`}>
              {thumb ? (
                <button
                  type="button"
                  onClick={() => setOpenIndex(index)}
                  aria-label="Åbn billede"
                  className="block max-h-96 w-full overflow-hidden rounded-lg"
                  style={{ aspectRatio: ratio }}
                >
                  <img
                    src={thumb}
                    alt=""
                    loading="lazy"
                    width={attachment.width ?? undefined}
                    height={attachment.height ?? undefined}
                    className="h-full w-full object-cover"
                  />
                </button>
              ) : (
                <p className="text-sm italic opacity-75">
                  Billedet kan ikke vises.
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {openIndex !== null && (
        <ChatMediaLightbox
          items={lightboxItems}
          index={openIndex}
          onClose={() => setOpenIndex(null)}
          onPrevious={openIndex > 0 ? () => setOpenIndex(openIndex - 1) : null}
          onNext={
            openIndex < attachments.length - 1
              ? () => setOpenIndex(openIndex + 1)
              : null
          }
        />
      )}
    </>
  )
}
