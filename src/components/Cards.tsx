import type { Card, Rank, Suit } from '@/engine/cards'

/** Drawn as paths, because phones can swap the text characters for emoji. */
const PIPS: Record<Suit, string> = {
  s: 'M12 1.5C9.6 5.6 2 9.2 2 14.6A4.9 4.9 0 0 0 10.7 17.6C10.5 19.6 9.7 21.3 8 22.5h8c-1.700-1.200-2.500-2.900-2.700-4.900A4.900 4.900 0 0 0 22 14.600C22 9.200 14.400 5.600 12 1.500Z',
  h: 'M12 22C9.8 18.2 1.6 13.9 1.6 7.900A5.600 5.600 0 0 1 12 5 5.600 5.600 0 0 1 22.400 7.900C22.400 13.900 14.200 18.200 12 22Z',
  d: 'M12 1.200 20.400 12 12 22.800 3.600 12Z',
  c: 'M12 1.600a4.800 4.800 0 0 0-3.900 7.600A4.900 4.900 0 1 0 10.700 17C10.500 19.400 9.700 21.300 8 22.500h8c-1.700-1.200-2.500-3.100-2.700-5.500A4.900 4.900 0 1 0 15.900 9.200A4.800 4.800 0 0 0 12 1.600Z',
}
const INK: Record<Suit, string> = { s: 'text-spade', h: 'text-heart', d: 'text-diamond', c: 'text-club' }
const SUIT_NAMES: Record<Suit, string> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
const RANK_NAMES: Partial<Record<Rank, string>> = { A: 'Ace', K: 'King', Q: 'Queen', J: 'Jack', T: 'Ten' }

const spoken = ({ rank, suit }: Card) => `${RANK_NAMES[rank] ?? rank} of ${SUIT_NAMES[suit]}`

const Pip = ({ suit, className }: { suit: Suit; className: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
    <path d={PIPS[suit]} />
  </svg>
)

export function HeroCards({ cards }: { cards: [Card, Card] }) {
  return (
    <div className="mt-2.5 flex shrink-0 justify-center gap-2" data-testid="hero-cards">
      {cards.map((card, i) => (
        <div
          key={i}
          role="img"
          aria-label={spoken(card)}
          className={`relative h-[108px] w-[82px] animate-deal rounded-[9px] bg-light tall:h-[124px] tall:w-[94px] short:h-[88px] short:w-[70px] ${INK[card.suit]}`}
          style={{ animationDelay: `${i * 40}ms` }}
        >
          <span className="absolute top-1 left-[9px] text-[54px] leading-none font-bold tracking-[-0.03em] font-stretch-[90%] tall:text-[62px] short:text-[44px]">
            {card.rank}
          </span>
          <Pip suit={card.suit} className="absolute right-[9px] bottom-[9px] size-[34px] tall:size-[39px] short:size-[27px]" />
        </div>
      ))}
    </div>
  )
}

/** The flop. `large` is for questions where it is the only thing on the table. */
export function Board({ cards, large = false }: { cards: readonly Card[]; large?: boolean }) {
  const size = large
    ? { card: 'h-[130px] w-[98px] tiny:h-28 tiny:w-[84px]', rank: 'text-[65px] tiny:text-[56px]', pip: 'size-[41px] tiny:size-[35px]' }
    : { card: 'h-[82px] w-[62px] short:h-[70px] short:w-[54px]', rank: 'text-[41px] short:text-[35px]', pip: 'size-[26px] short:size-[22px]' }
  return (
    <div className={`flex justify-center ${large ? 'gap-2' : 'gap-1.5'}`} data-testid="board">
      {cards.map((card, i) => (
        <div key={i} role="img" aria-label={spoken(card)} className={`relative animate-deal rounded-[9px] bg-light ${size.card} ${INK[card.suit]}`}>
          <span className={`absolute top-1 left-[9%] leading-none font-bold tracking-[-0.03em] font-stretch-[90%] ${size.rank}`}>{card.rank}</span>
          <Pip suit={card.suit} className={`absolute right-[9%] bottom-[7%] ${size.pip}`} />
        </div>
      ))}
    </div>
  )
}

export function MiniCards({ cards }: { cards: readonly Card[] }) {
  return (
    <span className="inline-flex shrink-0 gap-[3px]" role="img" aria-label={cards.map(spoken).join(', ')}>
      {cards.map((card, i) => (
        <span
          key={i}
          className={`inline-flex h-[26px] min-w-8 items-center justify-center gap-0.5 rounded bg-light px-1 text-[15px] leading-none font-bold ${INK[card.suit]}`}
        >
          {card.rank}
          <Pip suit={card.suit} className="size-[11px]" />
        </span>
      ))}
    </span>
  )
}
