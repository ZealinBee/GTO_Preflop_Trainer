import { creditFor, gradeFor, type Action, type Chart } from '@/engine/charts'
import { explain } from '@/engine/explain'
import type { Spot } from '@/engine/spots'
import { MiniCards } from './Cards'
import { RangeGrid } from './RangeGrid'
import { primaryButton } from './ui'

const DID: Record<Action, string> = { fold: 'You folded', check: 'You checked', call: 'You called', raise: 'You raised' }
export const NAME: Record<Action, string> = { fold: 'Fold', check: 'Check', call: 'Call', raise: 'Raise' }

interface Props {
  spot: Spot
  chart: Chart
  chosen: Action
  nextLabel: string
  onNext: () => void
}

/** A sheet over the table on phones, a panel beside it on desktop. */
export function Feedback({ spot, chart, chosen, nextLabel, onNext }: Props) {
  const grade = gradeFor(creditFor(chart, spot.hand, chosen))
  const { verdict, detail } = explain(chart, spot, chosen)
  return (
    <section
      aria-label="Explanation"
      data-testid="feedback"
      className="flex min-h-0 animate-rise flex-col rounded-t-[18px] bg-surface px-4 pt-4 pb-[calc(12px+env(safe-area-inset-bottom))] tiny:pt-3 wide:my-3 wide:mr-4 wide:self-center wide:rounded-[18px] wide:p-6"
    >
      <div className="-m-0.5 min-h-0 overflow-y-auto p-0.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] leading-tight font-[650] tracking-[-0.01em]">
              {grade === 'mistake' ? `${NAME[spot.correct]} was right` : grade === 'best' ? `${NAME[chosen]} is right` : 'Acceptable'}
            </h1>
            <p className="mt-0.5 text-[14px] text-muted">{grade === 'acceptable' ? `${DID[chosen]}. ${NAME[spot.correct]} is more common.` : DID[chosen]}</p>
          </div>
          <MiniCards cards={spot.cards} />
        </div>
        <p className="mt-2 mb-3 text-[15px] leading-[1.4] text-pretty tiny:mt-1 tiny:mb-2 tiny:text-[14px] tiny:leading-[1.3]">
          {verdict} {detail}
        </p>
        <RangeGrid chart={chart} hand={spot.hand} />
      </div>
      <button type="button" autoFocus className={`${primaryButton} mt-3`} onClick={onNext}>
        {nextLabel}
      </button>
    </section>
  )
}
