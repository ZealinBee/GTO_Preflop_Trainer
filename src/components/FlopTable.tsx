import { potBefore, bb, lastMove } from '@/engine/flop-explain'
import { SIZES, type FlopSpot } from '@/engine/flop'
import { Board, MiniCards } from './Cards'

/** Only two players are left on the flop, so the folded seats make way for the board. */
export function FlopTable({ spot }: { spot: FlopSpot }) {
  const { node, board } = spot
  const bets = { BTN: SIZES.bet, BB: node === 'facing_raise' ? SIZES.raise : 0 }
  const [hero, villain] = node === 'facing_bet' ? (['BB', 'BTN'] as const) : (['BTN', 'BB'] as const)
  const seat = (p: 'BTN' | 'BB', place: string) => (
    <div
      data-seat={p}
      className={`absolute left-1/2 flex h-11 w-28 -translate-1/2 flex-col justify-center rounded-[10px] bg-raised px-2.5 leading-[1.2] inset-ring-[1.5px] ${place} ${p === hero ? 'inset-ring-light' : 'inset-ring-edge'}`}
    >
      <span className="flex items-baseline justify-between text-[15px] font-[650]">
        {p}
        <span className="text-[13px] font-[450] text-muted">{(SIZES.stack - bets[p]).toFixed(1)}</span>
      </span>
      <span className="text-[12px] text-muted font-stretch-[88%]">{p === hero ? 'You' : 'Regular'}</span>
      {p === 'BTN' && (
        <span aria-label="Dealer" className="absolute -right-1.5 -bottom-1.5 grid size-[18px] place-items-center rounded-full bg-raised text-[11px] font-bold text-ink inset-ring inset-ring-edge">
          D
        </span>
      )}
    </div>
  )
  const chips = (p: 'BTN' | 'BB', place: string) =>
    bets[p] > 0 && (
      <span data-bet={p} className={`absolute left-1/2 flex animate-bet -translate-1/2 items-center gap-[5px] text-[14px] leading-none font-semibold whitespace-nowrap ${place}`}>
        <span className="size-2.5 rounded-full bg-light" />
        {bb(bets[p])}
      </span>
    )

  return (
    <div className="relative mx-3 mt-3 min-h-[224px] flex-1 short:mt-2" data-testid="table">
      <div className="absolute inset-x-[42px] inset-y-[22px] rounded-[140px] bg-surface inset-ring inset-ring-line" />
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 short:gap-[7px]">
        <Board cards={board} />
        <p className="flex items-baseline gap-1.5 leading-[1.1]" data-testid="pot">
          <span className="text-[20px] font-[650]">{bb(potBefore(node))}</span>
          <span className="text-[13px] text-muted">pot</span>
        </p>
      </div>
      {seat(villain, 'top-[22px]')}
      {seat(hero, 'top-[calc(100%-22px)]')}
      {chips(villain, 'top-[59px] tiny:top-[56px]')}
      {chips(hero, 'top-[calc(100%-59px)] tiny:top-[calc(100%-54px)]')}
    </div>
  )
}

/** The flop in one row, above the sheet. */
export function FlopStrip({ spot, always = false }: { spot: FlopSpot; always?: boolean }) {
  return (
    <div className={`flex min-h-14 flex-1 tiny:min-h-11 items-center justify-center gap-[18px] ${always ? '' : 'wide:hidden'}`}>
      <MiniCards cards={spot.board} />
      <p className="text-[13px] leading-[1.35] text-muted">
        <b className="block text-[15px] font-semibold text-ink">{bb(potBefore(spot.node))} pot</b>
        {lastMove[spot.node]}
      </p>
    </div>
  )
}
