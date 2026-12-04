import { Link } from 'react-router-dom'
import { HornfiskGame } from '../features/games/hornfisk/HornfiskGame'
import { Leaderboard } from '../features/games/Leaderboard'
import { RecentScores } from '../features/games/RecentScores'

export default function HornfiskPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-2.5 px-3 pt-2 pb-5 sm:gap-8 sm:p-6">
      <div className="flex flex-col gap-0.5 sm:gap-1">
        <Link
          to="/spil"
          className="inline-flex min-h-11 items-center self-start text-sm text-ink-muted underline"
        >
          ← Spil
        </Link>
        <h1 className="text-xl font-semibold text-ink-body sm:text-2xl">
          Hornfisketur
        </h1>
        <p className="text-xs text-ink-subtle sm:text-sm">
          Hornfisken kommer med bøgen. Kast, spol, giv tilslag og land så mange
          gram som muligt på et minut.
        </p>
      </div>
      <HornfiskGame />
      <Leaderboard game="hornfisk" heading="Resultatliste" />
      <RecentScores game="hornfisk" />
    </main>
  )
}
