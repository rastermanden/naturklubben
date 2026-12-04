import {
  ADMIN_ONLY_NOTIFICATION_KINDS,
  NOTIFICATION_KINDS,
  NOTIFICATION_KIND_LABELS,
  useNotificationPreferences,
} from './useNotificationPreferences'

/**
 * Til/fra for hver af notifikationerne ud over chatten. Hvert valg gemmes med
 * det samme, ligesom chat- og nyhedsvalget -- der er ikke noget "Gem" at
 * glemme. Vises også, når denne browser ikke selv kan tage imod notifikationer:
 * valget gælder medlemmets øvrige enheder.
 *
 * `isAdmin` kommer fra profilen. Typer, kun admins får, vises kun for admins.
 */
export function NotificationTypePreferences({
  isAdmin = false,
}: {
  isAdmin?: boolean
}) {
  const { preferences, isLoading, savingKind, saveFailed, setEnabled } =
    useNotificationPreferences()

  if (isLoading) return null

  const kinds = NOTIFICATION_KINDS.filter(
    (kind) => isAdmin || !ADMIN_ONLY_NOTIFICATION_KINDS.includes(kind),
  )

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-medium text-ink-body">
        Send mig en notifikation …
      </legend>
      {kinds.map((kind) => {
        const id = `notification-preference-${kind}`
        return (
          <div key={kind} className="flex min-h-11 items-center gap-2">
            <input
              id={id}
              type="checkbox"
              checked={preferences[kind]}
              disabled={savingKind !== undefined}
              onChange={(event) =>
                void setEnabled({ kind, enabled: event.target.checked })
              }
              className="h-6 w-6 shrink-0 rounded border-line-strong text-ink-muted disabled:opacity-50"
            />
            <label htmlFor={id} className="flex-1 text-sm text-ink-body">
              {NOTIFICATION_KIND_LABELS[kind]}
            </label>
            {savingKind === kind && (
              <span role="status" className="text-sm text-ink-subtle">
                Gemmer…
              </span>
            )}
          </div>
        )
      })}
      {saveFailed && (
        <p role="alert" className="text-sm text-danger">
          Valget kunne ikke gemmes. Prøv igen.
        </p>
      )}
    </fieldset>
  )
}
