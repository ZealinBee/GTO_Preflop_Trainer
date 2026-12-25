import Link from 'next/link'
import type { Action } from '@/engine/charts'
import { spotTitle } from '@/engine/explain'
import type { Spot } from '@/engine/spots'
import { MiniCards } from './Cards'
import { NAME } from './Feedback'
import { primaryButton, quietButton } from './ui'

const PAST: Record<Action, string> = { fold: 'folded', check: 'checked', call: 'called', raise: 'raised' }

export interface Answer {
  spot: Spot
  chosen: Action
}

export function Summary({ answers, onRestart }: { answers: readonly Answer[]; onRestart: () => void }) {
  const mistakes = answers.filter((a) => a.chosen !== a.spot.correct)
  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col pt-[env(safe-area-inset-top)]" data-testid="summary">
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        <h1 className="pt-6 text-[15px] font-semibold text-muted">Session over</h1>
        <p className="mt-1 text-[44px] leading-[1.1] font-semibold tracking-[-0.03em]">
          {answers.length - mistakes.length} <span className="font-normal text-dim">/ {answers.length}</span>
        </p>
        <p className="text-[13px] text-muted">right</p>

        <h2 className="mt-7 mb-2.5 text-[15px] font-semibold text-muted">
          {mistakes.length ? 'Mistakes' : 'No mistakes this session.'}
        </h2>
        <ul>
          {mistakes.map(({ spot, chosen }, i) => (
            <li key={i} className="flex min-h-14 items-center gap-3 border-t border-line py-2">
              <MiniCards cards={spot.cards} />
              <div>
                <p className="leading-[1.3] font-[550]">{spotTitle(spot)}</p>
                <p className="text-[13px] text-muted">
                  You {PAST[chosen]}. {NAME[spot.correct]} was right.
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid shrink-0 gap-1 px-4 pt-3 pb-[calc(8px+env(safe-area-inset-bottom))]">
        <button type="button" className={primaryButton} onClick={onRestart}>
          Train again
        </button>
        <Link href="/" className={quietButton}>
          Done
        </Link>
      </div>
    </main>
  )
}
