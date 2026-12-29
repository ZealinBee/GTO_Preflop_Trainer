import { costsOf, FLOP_ACTIONS, flopCredit, type FlopChoice, type FlopSet, type FlopSpot, type HandType, type Mix } from '@/engine/flop'
import { CHOICE_NAMES, didText, flopHeading, flopReason, HAND_TYPE_LABELS } from '@/engine/flop-explain'
import { MiniCards } from './Cards'
import { primaryButton } from './ui'

interface Props {
  set: FlopSet
  spot: FlopSpot
  chosen: FlopChoice
  nextLabel: string
  onNext: () => void
}

/** The same sheet as for the charts, with what each choice is worth in place of the grid. */
export function FlopFeedback({ set, spot, chosen, nextLabel, onNext }: Props) {
  const { node, flop, solved } = spot
  const credit = flopCredit(spot, chosen)
  return (
    <section
      aria-label="Explanation"
      data-testid="feedback"
      className="flex min-h-0 shrink-0 animate-rise flex-col rounded-t-[18px] bg-surface px-4 pt-4 pb-[calc(12px+env(safe-area-inset-bottom))] tiny:max-h-[calc(100%-44px)] tiny:pt-3 wide:my-3 wide:mr-4 wide:self-center wide:rounded-[18px] wide:p-6"
    >
      <div className="-mx-2 min-h-0 overflow-y-auto px-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[22px] leading-tight font-[650] tracking-[-0.01em]">{flopHeading(spot, chosen, credit)}</h1>
            <p className="mt-0.5 text-[14px] text-muted">{didText(chosen)}</p>
          </div>
          {spot.cards && <MiniCards cards={spot.cards} />}
        </div>
        <p className="mt-2 mb-3.5 text-[15px] leading-[1.4] text-pretty tiny:mt-1 tiny:mb-2 tiny:text-[14px] tiny:leading-[1.3]">{flopReason(set, spot, chosen)}</p>
        {solved && <Worth spot={spot} />}
        <h2 className="mb-2 text-[13px] font-semibold text-muted tiny:mb-1">
          How the {node === 'facing_bet' ? 'big blind' : 'button'} plays this flop, in %
        </h2>
        <ul className="grid gap-[3px] tiny:gap-px">
          {flop.types[node].map(({ type, mix }) => (
            <TypeRow key={type} type={type} mix={mix} yours={type === solved?.type} betting={node === 'how_often'} />
          ))}
        </ul>
        <Legend betting={node === 'how_often'} />
      </div>
      <button type="button" autoFocus className={`${primaryButton} mt-3.5 tiny:mt-2`} onClick={onNext}>
        {nextLabel}
      </button>
    </section>
  )
}

/** Bars share a scale from the worst choice to the best, because a loss has no length. */
function Worth({ spot }: { spot: FlopSpot }) {
  const { value } = spot.solved!
  const costs = costsOf(spot.solved!)
  const [low, high] = [Math.min(...Object.values(value)), Math.max(...Object.values(value))]
  const order = FLOP_ACTIONS.toSorted((a, b) => costs[a] - costs[b])
  return (
    <>
      <h2 className="mb-2 text-[13px] font-semibold text-muted tiny:mb-1">What each choice is worth, on average</h2>
      <ul className="mb-4 grid gap-1.5 tiny:mb-2 tiny:gap-0.5" data-testid="worth">
        {order.map((a) => {
          const best = a === spot.correct
          return (
            <li key={a} className="grid grid-cols-[52px_1fr_66px] items-center gap-2.5 text-[15px] leading-[1.4] tiny:text-[14px]">
              <span className="font-semibold">{CHOICE_NAMES[a]}</span>
              <span className={`h-2.5 min-w-[3px] rounded-[3px] ${best ? 'bg-light' : 'bg-line'}`} style={{ width: `${((value[a] - low) / (high - low)) * 100}%` }} />
              <span className={`text-right ${best ? 'font-semibold' : 'text-muted'}`}>
                {value[a] >= 0.05 ? '+' : value[a] <= -0.05 ? '−' : ''}
                {Math.abs(value[a]).toFixed(1)}bb
              </span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

const FILL = {
  raise: 'bg-raise font-[650] text-on-light',
  call: 'bg-call font-[650] text-white',
  fold: 'font-medium text-dim',
} as const

function TypeRow({ type, mix, yours, betting }: { type: HandType; mix: Mix; yours: boolean; betting: boolean }) {
  const parts = (['raise', 'call', 'fold'] as const).map((a) => ({ a, share: Math.round(mix[a]) })).filter((p) => p.share > 0)
  const name = (a: (typeof parts)[number]['a']) => (betting ? { raise: 'bet', call: '', fold: 'check' }[a] : a)
  return (
    <li
      aria-label={`${HAND_TYPE_LABELS[type]}${yours ? ', your hand' : ''}: ${parts.map((p) => `${name(p.a)} ${p.share}%`).join(', ')}`}
      className={`-mx-1.5 grid grid-cols-[118px_1fr] items-center gap-2.5 rounded-[7px] px-1.5 py-[3px] text-[14px] leading-[1.4] tiny:py-0 tiny:text-[13px] ${yours ? 'font-semibold text-ink inset-ring-2 inset-ring-light' : 'text-muted'}`}
    >
      {HAND_TYPE_LABELS[type]}
      <span className="flex h-5 overflow-hidden rounded-[3px] bg-ground text-center text-[12px] leading-5 tiny:h-[18px] tiny:leading-[18px] inset-ring inset-ring-line" aria-hidden>
        {parts.map(({ a, share }) => (
          <span key={a} className={FILL[a]} style={{ width: `${share}%` }}>
            {share > 9 && share}
          </span>
        ))}
      </span>
    </li>
  )
}

const Legend = ({ betting }: { betting: boolean }) => (
  <ul className="mt-2.5 flex justify-center gap-4 text-[13px] text-muted tiny:mt-1.5">
    {(betting ? [['bg-raise', 'Bet'], ['bg-ground', 'Check']] : [['bg-raise', 'Raise'], ['bg-call', 'Call'], ['bg-ground', 'Fold']]).map(([fill, label]) => (
      <li key={label} className="flex items-center gap-1.5">
        <span className={`size-3 rounded-[3px] ${fill} ${fill === 'bg-ground' ? 'inset-ring inset-ring-edge' : ''}`} />
        {label}
      </li>
    ))}
  </ul>
)
