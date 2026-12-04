import { Link } from 'react-router-dom'
import { Leaderboard } from '../features/games/Leaderboard'
import { RecentScores } from '../features/games/RecentScores'
import { StiGame } from '../features/games/sti/StiGame'

export default function StiPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 p-4 sm:p-6">
      <div className="flex flex-col gap-1">
        <Link
          to="/spil"
          className="inline-flex min-h-11 items-center self-start text-sm text-ink-muted underline"
        >
          ← Spil
        </Link>
        <h1 className="text-2xl font-semibold text-ink-body">Stifinderen</h1>
      </div>

      <StiGame />

      <Leaderboard game="sti" heading="Resultatliste" />
      <RecentScores game="sti" />
    </main>
  )
}
