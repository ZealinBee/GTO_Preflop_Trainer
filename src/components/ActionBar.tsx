import type { Action } from '@/engine/charts'
import type { LegalAction } from '@/engine/table'
import { NAME } from './Feedback'

/** Each action keeps its column, so an illegal one leaves a gap and nothing moves. */
const COLUMN: Record<Action, string> = { fold: 'col-start-1', check: 'col-start-2', call: 'col-start-2', raise: 'col-start-3' }
const KEY: Record<Action, string> = { fold: 'F', check: 'C', call: 'C', raise: 'R' }

const amountText = ({ action, amount }: LegalAction) =>
  amount === undefined ? undefined : action === 'raise' ? (amount === 100 ? 'all-in, 100bb' : `to ${amount}bb`) : `${amount}bb`

interface Props {
  legal: readonly LegalAction[]
  /** The button to light once there is an answer to show. Before that every button looks the same. */
  lit?: Action
  /** Left out when the choice was only acceptable. */
  tick?: boolean
  onChoose: (action: Action) => void
}

export function ActionBar({ legal, lit, tick, onChoose }: Props) {
  return (
    <div className="grid shrink-0 grid-cols-3 grid-rows-[64px] gap-2 px-4 pb-[calc(12px+env(safe-area-inset-bottom))]">
      {legal.map((option) => {
        const { action } = option
        const amount = amountText(option)
        const look = !lit
          ? 'bg-raised inset-ring inset-ring-edge active:bg-line'
          : lit === action
            ? 'bg-light text-on-light'
            : 'text-dim inset-ring inset-ring-line'
        return (
          <button
            key={action}
            type="button"
            data-action={action}
            aria-keyshortcuts={KEY[action]}
            aria-disabled={lit !== undefined}
            onClick={() => onChoose(action)}
            className={`relative row-start-1 flex h-16 flex-col items-center justify-center rounded-xl text-[17px] leading-tight font-[650] ${COLUMN[action]} ${look}`}
          >
            <span className="flex items-center gap-1.5">
              {lit === action && tick && (
                <svg viewBox="0 0 16 16" className="size-[15px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M2.5 8.500l3.700 3.700L13.500 4" />
                </svg>
              )}
              {NAME[action]}
            </span>
            {amount && <span className={`text-[13px] font-[450] ${lit ? '' : 'text-muted'}`}>{amount}</span>}
            <kbd className="absolute top-1.5 right-2 hidden font-sans text-[12px] font-normal opacity-60 wide:pointer-fine:block" aria-hidden>
              {KEY[action]}
            </kbd>
          </button>
        )
      })}
    </div>
  )
}
