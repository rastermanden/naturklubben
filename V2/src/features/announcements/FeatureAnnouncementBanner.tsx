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
      className="mx-4 mt-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-sunken px-3 py-2 sm:mt-4 sm:gap-3 sm:px-4 sm:py-3"
    >
      <div className="min-w-0">
        <h2
          id="feature-announcement-heading"
          className="text-sm font-semibold text-ink-body"
        >
          Nyt i appen
        </h2>
        <p className="text-sm text-ink-muted">
          {unread.length === 1
            ? 'Der er 1 nyhed, du ikke har set.'
            : `Der er ${unread.length} nyheder, du ikke har set.`}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          to="/nyheder"
          className="inline-flex min-h-11 items-center rounded-full border border-accent bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          Se nyheder
        </Link>
        <button
          type="button"
          onClick={() => void handleDismiss()}
          disabled={isDismissing}
          aria-label="Luk notifikation om nyt i appen"
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-line-strong px-4 py-2 text-sm font-medium text-ink-body hover:bg-surface-raised disabled:opacity-50"
        >
          Luk
        </button>
      </div>
    </aside>
  )
}
