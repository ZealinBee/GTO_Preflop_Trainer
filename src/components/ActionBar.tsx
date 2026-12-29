import type { ReactNode } from 'react'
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
    <AnswerRow>
      {legal.map((option) => (
        <AnswerButton
          key={option.action}
          id={option.action}
          name={NAME[option.action]}
          detail={amountText(option)}
          shortcut={KEY[option.action]}
          column={COLUMN[option.action]}
          state={!lit ? 'open' : lit === option.action ? 'lit' : 'past'}
          tick={tick}
          onClick={() => onChoose(option.action)}
        />
      ))}
    </AnswerRow>
  )
}

export const AnswerRow = ({ children }: { children: ReactNode }) => (
  <div className="grid shrink-0 grid-cols-3 grid-rows-[64px] gap-2 px-4 pb-[calc(12px+env(safe-area-inset-bottom))]">{children}</div>
)

interface ButtonProps {
  id: string
  name: string
  detail?: string
  shortcut: string
  column?: string
  /** `open` until there is an answer, then `lit` for the one to look at and `past` for the others. */
  state: 'open' | 'lit' | 'past'
  tick?: boolean
  onClick: () => void
}

const LOOK = {
  open: 'bg-raised inset-ring inset-ring-edge active:bg-line',
  lit: 'bg-light text-on-light',
  past: 'text-dim inset-ring inset-ring-line',
} as const

export function AnswerButton({ id, name, detail, shortcut, column = '', state, tick, onClick }: ButtonProps) {
  return (
    <button
      type="button"
      data-action={id}
      aria-keyshortcuts={shortcut}
      aria-disabled={state !== 'open'}
      onClick={onClick}
      className={`relative row-start-1 flex h-16 flex-col items-center justify-center rounded-xl text-[17px] leading-tight font-[650] ${column} ${LOOK[state]}`}
    >
      <span className="flex items-center gap-1.5">
        {state === 'lit' && tick && (
          <svg viewBox="0 0 16 16" className="size-[15px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M2.5 8.500l3.700 3.700L13.500 4" />
          </svg>
        )}
        {name}
      </span>
      {detail && <span className={`text-[13px] font-[450] ${state === 'open' ? 'text-muted' : ''}`}>{detail}</span>}
      <kbd className="absolute top-1.5 right-2 hidden font-sans text-[12px] font-normal opacity-60 wide:pointer-fine:block" aria-hidden>
        {shortcut}
      </kbd>
    </button>
  )
}
