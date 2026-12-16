import { useConvexAuth, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { fieldsContainMemberOnlyTerm } from '../../../convex/memberOnlyTerm'

/**
 * Klubbens aktiviteter. Query'en virker uden login, men rækker med
 * medlemsudtrykket kommer kun med, når kaldet har en profil. Klienten lader
 * dem også ude, mens det ikke er afgjort, at der er en session -- så et
 * forældet svar ikke kan tegne dem på forsiden.
 *
 * `limit` bruges af forsiden, der kun viser de tre øverste; rækkefølgen er
 * `sortOrder`, som admin kan ændre.
 */
export function useActivities(limit?: number) {
  const { isAuthenticated, isLoading } = useConvexAuth()
  const activities = useQuery(
    api.calendar.activities,
    limit === undefined ? {} : { limit },
  )
  if (activities === undefined) return undefined
  if (isAuthenticated && !isLoading) return activities
  return activities.filter(
    (activity) =>
      !fieldsContainMemberOnlyTerm([
        activity.title,
        activity.description,
        activity.linkUrl,
        activity.linkLabel,
      ]),
  )
}
