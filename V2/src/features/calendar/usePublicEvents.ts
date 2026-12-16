import { useConvexAuth, useQuery } from 'convex/react'
import { api } from '../../../convex/_generated/api'
import { fieldsContainMemberOnlyTerm } from '../../../convex/memberOnlyTerm'
import { startOfDay } from './pastEvents'

/**
 * Den offentlige kalender: de begivenheder, en arrangør har åbnet for
 * ikke-medlemmer. Query'en virker uden login. Uden en session udelades en
 * begivenhed, hvis titel, beskrivelse eller sted nævner medlemsudtrykket.
 */
export function usePublicEvents(now: Date = new Date()) {
  const { isAuthenticated, isLoading } = useConvexAuth()
  const events = useQuery(api.calendar.publicEvents, {
    dayStart: startOfDay(now),
  })
  if (events === undefined) return undefined
  if (isAuthenticated && !isLoading) return events
  return events.filter(
    (event) =>
      !fieldsContainMemberOnlyTerm([
        event.title,
        event.description,
        event.location,
      ]),
  )
}
