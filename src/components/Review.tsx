import { useEffect, useState } from 'react'
import { creditFor, gradeFor, type Action, type ChartSet } from '@/engine/charts'
import { spotTitle } from '@/engine/explain'
import type { Spot } from '@/engine/spots'
import { MiniCards } from './Cards'
import { Feedback, NAME } from './Feedback'
import { SpotStrip } from './Table'
import { primaryButton, quietButton } from './ui'
import { WaitingNote } from './WaitingNote'

const PAST: Record<Action, string> = { fold: 'folded', check: 'checked', call: 'called', raise: 'raised' }

export interface Answer {
  spot: Spot
  chosen: Action
}

/** Counts from the old number to the new one, once. */
function useCount(from: number, to: number): number {
  const [value, setValue] = useState(from)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setValue(to)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(Math.max((now - start) / 400, 0), 1)
      setValue(from + (to - from) * (1 - (1 - t) ** 3))
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [from, to])
  return Math.round(value)
}

function RatingChange({ from, to }: { from: number; to: number }) {
  const [before, after] = [Math.round(from), Math.round(to)]
  const change = useCount(0, after - before)
  return (
    <div data-testid="rating-change">
      <p className="text-[44px] leading-[1.1] font-semibold tracking-[-0.03em]">
        {change > 0 ? '+' : change < 0 ? '−' : ''}
        {Math.abs(change)}
      </p>
      <p className="text-[13px] text-muted">
        rating, {before} to {after}
      </p>
    </div>
  )
}

interface Props {
  /** The charts the answers were graded with. */
  set: ChartSet
  answers: readonly Answer[]
  isReplay: boolean
  /** Missing after a replay, which is not rated, and when the rating is not known yet. */
  rating?: { from: number; to: number }
  onReplay: (spots: Spot[]) => void
  onTrain: () => void
  onLeave: () => void
}

export function Review({ set, answers, isReplay, rating, onReplay, onTrain, onLeave }: Props) {
  const [open, setOpen] = useState<Answer>()
  const gradeOf = ({ spot, chosen }: Answer) => gradeFor(creditFor(set.byId(spot.chartId), spot.hand, chosen))
  const mistakes = answers.filter((a) => gradeOf(a) === 'mistake')
  const acceptable = answers.filter((a) => gradeOf(a) === 'acceptable').length

  if (open) {
    return (
      <main className="mx-auto flex h-dvh max-w-[480px] flex-col justify-end overflow-hidden pt-[env(safe-area-inset-top)]">
        <SpotStrip table={open.spot.table} hero={open.spot.lineup.hero} always />
        <Feedback
          spot={open.spot}
          chart={set.byId(open.spot.chartId)}
          chosen={open.chosen}
          nextLabel="Back to the review"
          onNext={() => setOpen(undefined)}
        />
      </main>
    )
  }

  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col pt-[env(safe-area-inset-top)]" data-testid="review">
      <div className="min-h-0 flex-1 overflow-y-auto px-4">
        <h1 className="pt-5 text-[15px] font-semibold">{isReplay ? 'Replay review' : 'Session review'}</h1>
        <div className="mt-2 grid grid-cols-2">
          <div data-testid="score">
            <p className="text-[44px] leading-[1.1] font-semibold tracking-[-0.03em]">
              {answers.length - mistakes.length} <span className="font-normal text-dim">/ {answers.length}</span>
            </p>
            <p className="text-[13px] text-muted">right{acceptable > 0 && `, ${acceptable} only acceptable`}</p>
          </div>
          {rating && <RatingChange {...rating} />}
        </div>
        {isReplay && <p className="mt-2 text-[13px] text-muted">Replays do not change your rating.</p>}

        <h2 className="mt-6 mb-2.5 text-[15px] font-semibold text-muted">
          {mistakes.length ? 'Mistakes' : isReplay ? 'No mistakes this time.' : 'No mistakes this session.'}
        </h2>
        <ul>
          {mistakes.map((mistake) => (
            <li key={answers.indexOf(mistake)} className="border-t border-line">
              <button type="button" onClick={() => setOpen(mistake)} className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                <MiniCards cards={mistake.spot.cards} />
                <span>
                  <span className="block leading-[1.3] font-[550]">{spotTitle(mistake.spot)}</span>
                  <span className="block text-[13px] text-muted">
                    You {PAST[mistake.chosen]}. {NAME[mistake.spot.correct]} was right.
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid shrink-0 gap-1 px-4 pt-3 pb-[calc(8px+env(safe-area-inset-bottom))]">
        <WaitingNote />
        {mistakes.length > 0 ? (
          <button type="button" className={primaryButton} onClick={() => onReplay(mistakes.map((m) => m.spot))}>
            Replay {mistakes.length} {mistakes.length === 1 ? 'mistake' : 'mistakes'}
          </button>
        ) : (
          <button type="button" className={primaryButton} onClick={onTrain}>
            Train again
          </button>
        )}
        <button type="button" className={quietButton} onClick={onLeave}>
          Done
        </button>
      </div>
    </main>
  )
}
