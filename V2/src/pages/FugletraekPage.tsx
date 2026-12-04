import { Link } from 'react-router-dom'
import { Leaderboard } from '../features/games/Leaderboard'
import { RecentScores } from '../features/games/RecentScores'
import { FugletraekGame } from '../features/games/fugletraek/FugletraekGame'

export default function FugletraekPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <Link
          to="/spil"
          className="inline-flex min-h-11 items-center self-start text-sm text-ink-muted underline"
        >
          ← Spil
        </Link>
        <h1 className="text-2xl font-semibold text-ink-body">Fugletræk</h1>
      </div>

      <FugletraekGame />

      <Leaderboard game="fugletraek" heading="Resultatliste" />
      <RecentScores game="fugletraek" />
    </main>
  )
}
