import { Link, useLocation } from 'react-router-dom'
import { useConvexAuth } from 'convex/react'
import { useActivities } from '../features/activities/useActivities'

/**
 * Forsiden. Aktiviteterne hentes uden login. Et medlemsudtryk i en række
 * kommer ikke med for en gæst; resten af appen kræver et medlemskab.
 */
function HeroPage() {
  const location = useLocation()
  const authRequired = (location.state as { authRequired?: boolean } | null)
    ?.authRequired
  const { isAuthenticated, isLoading } = useConvexAuth()
  const activities = useActivities(3) ?? []

  return (
    <main>
      <section className="flex min-h-[70svh] flex-col items-center justify-center gap-6 bg-surface-sunken p-6 text-center">
        <div className="flex flex-col gap-3">
          <h1 className="text-4xl font-semibold text-ink-body sm:text-5xl">
            Naturklubben
          </h1>
          <p className="mx-auto max-w-prose text-lg text-ink-muted">
            Vi mødes om naturen — vandreture, fugletårne og fælles oprydninger.
            Log ind for at se kalender, billeder og chat med de andre medlemmer.
          </p>
        </div>

        {authRequired && (
          <p role="alert" className="max-w-prose text-sm text-warn">
            Du skal være logget ind for at se den side.
          </p>
        )}

        <div className="flex flex-wrap justify-center gap-3">
          {isAuthenticated ? (
            <Link
              to="/kalender"
              className="flex min-h-11 items-center rounded bg-accent px-5 py-2 text-white"
            >
              Gå til kalender
            </Link>
          ) : (
            !isLoading && (
              <Link
                to="/login"
                className="flex min-h-11 items-center rounded bg-accent px-5 py-2 text-white"
              >
                Log ind
              </Link>
            )
          )}
          {!isAuthenticated && !isLoading && (
            <Link
              to="/proevemedlemskab"
              className="flex min-h-11 items-center rounded border border-accent px-5 py-2 text-ink-muted"
            >
              Ansøg om prøvemedlemskab
            </Link>
          )}
          <Link
            to="/aktiviteter"
            className="flex min-h-11 items-center rounded border border-accent px-5 py-2 text-ink-muted"
          >
            Se aktiviteter
          </Link>
          {!isAuthenticated && (
            <Link
              to="/kalender/offentlig"
              className="flex min-h-11 items-center rounded border border-accent px-5 py-2 text-ink-muted"
            >
              Se åbne ture
            </Link>
          )}
        </div>

        <figure className="w-full max-w-3xl">
          <video
            className="aspect-video w-full rounded border border-line-soft bg-black"
            controls
            muted
            playsInline
            preload="metadata"
            poster={`${import.meta.env.BASE_URL}film/poster.jpg`}
            aria-label="Film om Naturklubben"
          >
            <source
              src={`${import.meta.env.BASE_URL}film/naturklubben.mp4`}
              type="video/mp4"
            />
            Din browser kan ikke afspille filmen.
          </video>
          <figcaption className="mt-2 text-sm text-ink-muted">
            Film om klubben. Tryk på play, og slå lyden til, hvis du vil høre
            den.
          </figcaption>
        </figure>
      </section>

      {activities.length > 0 && (
        <section className="mx-auto max-w-4xl p-6">
          <h2 className="mb-4 text-center text-xl font-semibold text-ink-body">
            Det laver vi
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {activities.map((activity) => (
              <div
                key={activity.id}
                className="rounded border border-line-soft p-4"
              >
                <h3 className="font-medium text-ink-body">{activity.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">
                  {activity.description}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4 text-center">
            <Link to="/aktiviteter" className="text-ink-muted underline">
              Se alle aktiviteter
            </Link>
          </div>
        </section>
      )}
    </main>
  )
}

export default HeroPage
