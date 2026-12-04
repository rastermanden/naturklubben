import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { isChatPath } from '../../lib/isChatPath'
import { useFeatureAnnouncements } from './useFeatureAnnouncements'

/**
 * Kort notifikation i app-shellen, når medlemmet har ulæste nyheder om nye
 * funktioner. Selve listen af nyheder (titel, dato og tekst) bor på
 * `/nyheder`, så forsiden og de øvrige sider ikke fyldes op.
 *
 * Komponenten er samtidig det sted, der beder serveren om at sende
 * push-notifikationen -- se `useFeatureAnnouncements`. Den skal derfor
 * forblive monteret i app-shellen, også når notifikationen skjules på
 * `/nyheder` eller efter lukning.
 */
export function FeatureAnnouncementBanner() {
  const { unread, isLoading, markAsRead } = useFeatureAnnouncements()
  const { pathname } = useLocation()
  const [isDismissing, setIsDismissing] = useState(false)

  if (isLoading || unread.length === 0) return null
  const path = pathname.replace(/\/+$/, '').toLowerCase()
  // På Nyheder-siden ser medlemmet allerede hele listen.
  if (path === '/nyheder') return null
  // Chatten fylder præcis skærmen, så notifikationen ville æde beskedlisten.
  if (isChatPath(path)) return null

  async function handleDismiss() {
    if (isDismissing) return
    setIsDismissing(true)
    try {
      await markAsRead(unread.map(({ id }) => id))
    } finally {
      setIsDismissing(false)
    }
  }

  return (
    <aside
      aria-labelledby="feature-announcement-heading"
      className="mx-4 mt-2 flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface-sunken px-3 py-1 sm:mt-4 sm:gap-3 sm:px-4 sm:py-2"
    >
      <div className="min-w-0 flex-1 text-sm">
        <h2
          id="feature-announcement-heading"
          className="block font-semibold text-ink-body sm:inline"
        >
          Nyt i appen
        </h2>
        <p className="inline text-ink-muted sm:ml-1">
          {unread.length === 1
            ? 'Der er 1 nyhed, du ikke har set.'
            : `Der er ${unread.length} nyheder, du ikke har set.`}
        </p>
      </div>
      <Link
        to="/nyheder"
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-accent bg-accent px-3 text-sm font-medium text-white hover:bg-accent-hover"
      >
        Se nyheder
      </Link>
      <button
        type="button"
        onClick={() => void handleDismiss()}
        disabled={isDismissing}
        aria-label="Luk notifikation om nyt i appen"
        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full border border-line-strong px-1 text-sm font-medium text-ink-body hover:bg-surface-raised disabled:opacity-50"
      >
        Luk
      </button>
    </aside>
  )
}
