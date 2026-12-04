import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { isChatPath } from '../../lib/isChatPath'
import { useCurrentProfile } from '../auth/useCurrentProfile'
import { useFeatureAnnouncements } from '../announcements/useFeatureAnnouncements'
import { hasAnsweredPronouns } from './pronouns'
import {
  isPronounsReminderSnoozed,
  snoozePronounsReminder,
} from './pronounsReminderStorage'

/**
 * Samme påmindelse som i den nuværende app. Den læser den indloggedes profil
 * fra Convex i stedet for et Supabase-opslag.
 */
export function PronounsReminder() {
  const { profile } = useCurrentProfile()
  const { pathname } = useLocation()
  const [snoozed, setSnoozed] = useState(false)
  const userId = profile?._id
  const { unread, isLoading: announcementsLoading } = useFeatureAnnouncements()
  // Ét banner ad gangen: "Nyt i appen" går først, og påmindelsen venter,
  // til nyhederne er set (eller siden er Nyheder, hvor banneret er skjult).
  const announcementBannerShowing =
    announcementsLoading ||
    (unread.length > 0 &&
      pathname.replace(/\/+$/, '').toLowerCase() !== '/nyheder')

  if (
    !userId ||
    pathname === '/profil' ||
    // Chatten fylder præcis skærmen, så påmindelsen ville æde beskedlisten.
    isChatPath(pathname) ||
    snoozed ||
    announcementBannerShowing ||
    isPronounsReminderSnoozed(userId)
  ) {
    return null
  }
  if (hasAnsweredPronouns(profile.pronouns)) return null

  return (
    <aside
      aria-labelledby="pronouns-reminder-heading"
      className="mx-4 mt-2 flex shrink-0 items-center gap-2 rounded-xl border border-line bg-surface-sunken px-3 py-1 sm:mt-4 sm:gap-3 sm:px-4 sm:py-2"
    >
      <div className="min-w-0 flex-1 text-sm">
        <h2 id="pronouns-reminder-heading" className="font-medium text-ink">
          Hvad er dine pronominer?
        </h2>
        <p className="hidden text-ink-body sm:block">
          Fortæl de andre, hvad du gerne vil kaldes -- hun, han, de, hen eller
          noget helt andet. Det tager et øjeblik på din profil, og du kan også
          vælge ikke at oplyse det.
        </p>
      </div>
      <Link
        to="/profil"
        className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-accent bg-accent px-4 text-sm text-white"
      >
        Udfyld
      </Link>
      <button
        type="button"
        onClick={() => {
          snoozePronounsReminder(userId)
          setSnoozed(true)
        }}
        className="min-h-11 shrink-0 rounded px-2 text-sm text-ink-muted underline"
      >
        Ikke nu
      </button>
    </aside>
  )
}
