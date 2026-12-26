import type { KeyboardEvent, PointerEvent } from 'react'
import { ALL_HANDS, cellOf, handAt, type HandClass } from '@/engine/cards'
import { actionFor, handsWith, type Action, type Chart } from '@/engine/charts'
import { rangePct } from '@/engine/range'

/** Told apart by brightness and text colour as well as hue: bright, mid-dark, empty. */
const FILL: Record<Action, string> = {
  raise: 'bg-raise font-bold text-on-light',
  call: 'bg-call font-semibold text-white',
  fold: 'bg-ground font-medium text-dim',
  check: 'bg-ground font-medium text-dim',
}
const LABEL: Record<Action, string> = { raise: 'Raise', call: 'Call', fold: 'Fold', check: 'Check' }

const spoken = (hand: HandClass) =>
  hand.length === 2 ? `${hand} pair` : `${hand.slice(0, 2)} ${hand.endsWith('s') ? 'suited' : 'offsuit'}`

const ARROWS: Record<string, [row: number, col: number]> = {
  ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
}
const onGrid = (n: number) => Math.min(Math.max(n, 0), 12)

interface Props {
  chart: Chart
  /** The hand to outline. */
  hand?: HandClass
  /** Makes the grid respond to taps, drags and arrow keys. */
  onPick?: (hand: HandClass) => void
}

export function RangeGrid({ chart, hand, onPick }: Props) {
  // Cells are too small to aim at, so a finger can slide across them instead.
  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const cell = (at: number, size: number) => onGrid(Math.floor((at / size) * 13))
    onPick?.(handAt({ row: cell(e.clientY - box.top, box.height), col: cell(e.clientX - box.left, box.width) }))
  }
  const pickWithKeys = (e: KeyboardEvent) => {
    const step = ARROWS[e.key]
    if (!step) return
    e.preventDefault()
    const from = hand ? cellOf(hand) : { row: 0, col: 0 }
    onPick?.(handAt({ row: onGrid(from.row + step[0]), col: onGrid(from.col + step[1]) }))
  }
  const shown = (['raise', 'call'] as const).filter((a) => handsWith(chart, a).length > 0)
  return (
    <div>
      <div
        role="group"
        aria-label={onPick ? 'Range grid. Use the arrow keys to choose a hand.' : 'Range grid'}
        data-testid="grid"
        className={`mx-auto grid w-full max-w-[420px] grid-cols-13 gap-[1.5px] ${onPick ? 'cursor-pointer touch-none select-none' : ''}`}
        {...(onPick && {
          tabIndex: 0,
          onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            pickAt(e)
          },
          onPointerMove: (e: PointerEvent<HTMLDivElement>) => e.buttons > 0 && pickAt(e),
          onKeyDown: pickWithKeys,
        })}
      >
        {ALL_HANDS.map((h) => {
          const action = actionFor(chart, h)
          return (
            <span
              key={h}
              role="img"
              aria-label={`${spoken(h)}, ${action}${h === hand ? (onPick ? ', chosen' : ', your hand') : ''}`}
              className={`grid h-[clamp(20px,3vh,25.5px)] place-items-center rounded-[3px] text-[12px] leading-none font-stretch-[84%] tiny:h-[18.5px] wide:h-[30px] wide:text-[13px] ${FILL[action]} ${
                h === hand ? `z-1 outline-[2.5px] -outline-offset-1 outline-light ${action === 'raise' ? '' : 'font-bold text-ink'}` : ''
              }`}
            >
              {h.slice(0, 2)}
            </span>
          )
        })}
      </div>
      <ul className="mt-2.5 flex justify-center gap-4 text-[13px] text-muted">
        {shown.map((a) => (
          <li key={a} className="flex items-center gap-1.5">
            <span className={`size-3 rounded-[3px] ${a === 'raise' ? 'bg-raise' : 'bg-call'}`} />
            {LABEL[a]} {rangePct(handsWith(chart, a)).toFixed(1)}%
          </li>
        ))}
        <li className="flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] bg-ground inset-ring inset-ring-edge" />
          {LABEL[chart.defaultAction]}
        </li>
      </ul>
      <p className="mt-1.5 text-center text-[12px] text-dim tiny:hidden">Suited above the diagonal, offsuit below</p>
    </div>
  )
}
