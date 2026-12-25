import { ALL_HANDS, type HandClass } from '@/engine/cards'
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

export function RangeGrid({ chart, hand }: { chart: Chart; hand: HandClass }) {
  const shown = (['raise', 'call'] as const).filter((a) => handsWith(chart, a).length > 0)
  return (
    <div>
      <div
        role="group"
        aria-label="Range grid"
        data-testid="grid"
        className="mx-auto grid w-full max-w-[420px] grid-cols-13 gap-[1.5px]"
      >
        {ALL_HANDS.map((h) => {
          const action = actionFor(chart, h)
          return (
            <span
              key={h}
              role="img"
              aria-label={`${spoken(h)}, ${action}${h === hand ? ', your hand' : ''}`}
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
