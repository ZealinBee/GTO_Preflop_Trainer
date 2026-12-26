import { profiles } from '@/charts'
import type { ProfileId } from '@/engine/charts'
import { POSITIONS, type Position } from '@/engine/positions'
import { potOf, type TableState } from '@/engine/table'

/** Clockwise from hero at the bottom, so the next player to act sits on hero's left. */
const SEATS = [
  'left-1/2 top-[calc(100%-22px)]',
  'left-[46px] top-[69%]',
  'left-[46px] top-[29%]',
  'left-1/2 top-[22px]',
  'left-[calc(100%-46px)] top-[29%]',
  'left-[calc(100%-46px)] top-[69%]',
]
/** Side bets sit level with their seat, which keeps them clear of the pot on short screens. */
const BETS = [
  'left-1/2 top-[calc(100%-59px)] -translate-x-1/2',
  'left-[101px] top-[69%]',
  'left-[101px] top-[29%]',
  'left-1/2 top-[59px] -translate-x-1/2',
  'right-[101px] top-[29%]',
  'right-[101px] top-[69%]',
]

interface Props {
  table: TableState
  hero: Position
  profileOf: (position: Position) => ProfileId
}

export function Table({ table, hero, profileOf }: Props) {
  const slotOf = (p: Position) => (POSITIONS.indexOf(p) - POSITIONS.indexOf(hero) + 6) % 6
  const acted = new Set(table.history.filter((h) => h.move.type !== 'fold').map((h) => h.position))

  return (
    <div className="relative mx-3 mt-3 min-h-[210px] flex-1 short:mt-2" data-testid="table">
      <div className="absolute inset-x-[42px] inset-y-[22px] rounded-[140px] bg-surface inset-ring inset-ring-line" />

      <ul>
        {POSITIONS.map((p) => {
          const { stack, folded } = table.seats[p]
          const look =
            p === hero
              ? 'bg-raised inset-ring-[1.5px] inset-ring-light'
              : folded
                ? 'bg-ground inset-ring inset-ring-line'
                : acted.has(p)
                  ? 'bg-raised inset-ring-[1.5px] inset-ring-edge'
                  : 'bg-raised'
          return (
            <li
              key={p}
              data-seat={p}
              className={`absolute flex h-11 w-[92px] -translate-1/2 flex-col justify-center rounded-[10px] px-[9px] leading-[1.2] ${SEATS[slotOf(p)]} ${look}`}
            >
              <span className={`flex items-baseline justify-between text-[15px] ${folded ? 'text-dim' : 'font-[650]'}`}>
                {p}
                <span className={`text-[13px] font-[450] ${folded ? '' : 'text-muted'}`}>{stack}</span>
              </span>
              <span className={`text-[12px] whitespace-nowrap font-stretch-[88%] ${folded ? 'text-dim' : 'text-muted'}`}>
                {p === hero ? 'You' : folded ? 'Folded' : profiles[profileOf(p)].label}
              </span>
              {p === 'BTN' && (
                <span
                  aria-label="Dealer"
                  className="absolute -right-1.5 -bottom-1.5 grid size-[18px] place-items-center rounded-full bg-raised text-[11px] font-bold text-ink inset-ring inset-ring-edge"
                >
                  D
                </span>
              )}
            </li>
          )
        })}
      </ul>

      {POSITIONS.filter((p) => table.seats[p].committed > 0).map((p) => (
        <span
          // The amount is in the key, so a new bet moves in and an old one stays still.
          key={`${p} ${table.seats[p].committed}`}
          data-bet={p}
          className={`absolute flex animate-bet -translate-y-1/2 items-center gap-[5px] text-[14px] leading-none whitespace-nowrap ${BETS[slotOf(p)]} ${table.seats[p].folded ? 'text-muted' : 'font-semibold'}`}
        >
          <span className={`size-2.5 rounded-full bg-light ${table.seats[p].folded ? 'opacity-55' : ''}`} />
          {table.seats[p].committed}bb
        </span>
      ))}

      <p className="absolute top-1/2 left-1/2 -translate-1/2 text-center" data-testid="pot">
        <span className="block text-[22px] leading-[1.15] font-[650]">{potOf(table)}bb</span>
        <span className="block text-[13px] leading-[1.15] text-muted">pot</span>
      </p>
    </div>
  )
}

/** The table folded into one row, in acting order. Shown above the feedback sheet on phones. */
export function SpotStrip({ table, hero, always = false }: Pick<Props, 'table' | 'hero'> & { always?: boolean }) {
  return (
    <ul className={`grid flex-[1_0_auto] grid-cols-6 content-center px-2.5 pt-2 pb-2.5 text-center leading-tight ${always ? '' : 'wide:hidden'}`}>
      {POSITIONS.map((p) => {
        const { folded, committed } = table.seats[p]
        const did = p === hero ? 'you' : folded ? 'fold' : committed > 0 ? `${committed}bb` : 'to act'
        return (
          <li key={p} className={`text-[14px] ${folded ? 'text-dim' : 'font-[650]'}`}>
            {p}
            <span className={`block text-[12px] font-[450] ${folded ? '' : 'text-muted'}`}>{did}</span>
          </li>
        )
      })}
    </ul>
  )
}
