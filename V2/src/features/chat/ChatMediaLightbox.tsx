import { useEffect, useRef } from 'react'

export interface ChatLightboxItem {
  kind: 'image' | 'video'
  url: string | null
  thumbnailUrl: string | null
  width: number | null
  height: number | null
}

export function ChatMediaLightbox({
  items,
  index,
  onClose,
  onPrevious,
  onNext,
}: {
  items: readonly ChatLightboxItem[]
  index: number
  onClose: () => void
  onPrevious: (() => void) | null
  onNext: (() => void) | null
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null)
  const item = items[index]

  useEffect(() => {
    closeButtonRef.current?.focus()
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') onPrevious?.()
      if (event.key === 'ArrowRight') onNext?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrevious, onNext])

  if (item === undefined) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={item.kind === 'video' ? 'Video' : 'Billede'}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 px-4 pt-14 pb-[max(2rem,env(safe-area-inset-bottom))]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <button
        ref={closeButtonRef}
        type="button"
        onClick={onClose}
        aria-label="Luk"
        className="fixed top-[max(1rem,env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] z-10 flex h-11 w-11 items-center justify-center rounded text-2xl text-white"
      >
        ×
      </button>
      {onPrevious && (
        <button
          type="button"
          onClick={onPrevious}
          aria-label="Forrige"
          className="fixed top-1/2 left-2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-2xl text-white"
        >
          ‹
        </button>
      )}
      {onNext && (
        <button
          type="button"
          onClick={onNext}
          aria-label="Næste"
          className="fixed top-1/2 right-2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded text-2xl text-white"
        >
          ›
        </button>
      )}
      {item.kind === 'video' && item.url ? (
        <video
          src={item.url}
          poster={item.thumbnailUrl ?? undefined}
          controls
          playsInline
          preload="metadata"
          className="max-h-[85vh] max-w-full"
        />
      ) : item.url ? (
        <img
          src={item.url}
          alt=""
          className="max-h-[85vh] max-w-full object-contain"
        />
      ) : (
        <p className="text-white">Filen kan ikke vises.</p>
      )}
    </div>
  )
}
