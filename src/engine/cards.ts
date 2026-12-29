import type { Rng } from './rng'

/** High to low, which is also the row and column order of the 13x13 grid. */
export const RANKS = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'] as const
export type Rank = (typeof RANKS)[number]

export const SUITS = ['s', 'h', 'd', 'c'] as const
export type Suit = (typeof SUITS)[number]

export interface Card {
  rank: Rank
  suit: Suit
}

/** "Ks7h2d" or "5c5d" as cards. */
export function cardsOf(text: string): Card[] {
  const cards: Card[] = []
  for (let i = 0; i < text.length; i += 2) {
    const [rank, suit] = [text[i] as Rank, text[i + 1] as Suit]
    if (!RANKS.includes(rank) || !SUITS.includes(suit)) throw new Error(`"${text}" is not a list of cards`)
    cards.push({ rank, suit })
  }
  return cards
}

/** One of the 169 starting hands: "AA", "AKs" or "AKo". The higher rank is always first. */
export type HandClass = string

export interface GridCell {
  row: number
  col: number
}

const rankAt = (i: number): Rank => {
  const rank = RANKS[i]
  if (!rank) throw new Error(`No rank at index ${i}`)
  return rank
}

/** Pairs run down the diagonal, suited hands sit above it and offsuit hands below. */
export function handAt({ row, col }: GridCell): HandClass {
  const a = rankAt(Math.min(row, col))
  const b = rankAt(Math.max(row, col))
  if (row === col) return a + b
  return a + b + (row < col ? 's' : 'o')
}

/** All 169 hands, in grid order: left to right, top to bottom. */
export const ALL_HANDS: readonly HandClass[] = RANKS.flatMap((_, row) =>
  RANKS.map((_, col) => handAt({ row, col })),
)

const CELLS: ReadonlyMap<HandClass, GridCell> = new Map(
  ALL_HANDS.map((hand, i) => [hand, { row: Math.floor(i / 13), col: i % 13 }]),
)

export function cellOf(hand: HandClass): GridCell {
  const cell = CELLS.get(hand)
  if (!cell) throw new Error(`"${hand}" is not a starting hand`)
  return cell
}

export const isHandClass = (text: string): text is HandClass => CELLS.has(text)

export const TOTAL_COMBOS = 1326

/** Pairs have 6 combos, suited hands 4 and offsuit hands 12. */
export function comboCount(hand: HandClass): number {
  const { row, col } = cellOf(hand)
  return row === col ? 6 : row < col ? 4 : 12
}

/** Every pair of real cards that makes up a hand. */
export function combosOf(hand: HandClass): [Card, Card][] {
  const { row, col } = cellOf(hand)
  const high = rankAt(Math.min(row, col))
  const low = rankAt(Math.max(row, col))
  const combos: [Card, Card][] = []
  SUITS.forEach((a, i) => {
    SUITS.forEach((b, j) => {
      const wanted = row === col ? i < j : row < col ? i === j : i !== j
      if (wanted) combos.push([{ rank: high, suit: a }, { rank: low, suit: b }])
    })
  })
  return combos
}

export const dealHand = (hand: HandClass, rng: Rng): [Card, Card] => rng.pick(combosOf(hand))

export function classOf([a, b]: readonly [Card, Card]): HandClass {
  const i = RANKS.indexOf(a.rank)
  const j = RANKS.indexOf(b.rank)
  const [row, col] = a.suit === b.suit ? [Math.min(i, j), Math.max(i, j)] : [Math.max(i, j), Math.min(i, j)]
  return handAt({ row, col })
}

export type HandCategory =
  | 'pair'
  | 'suited_ace'
  | 'offsuit_ace'
  | 'suited_broadway'
  | 'offsuit_broadway'
  | 'suited_connector'
  | 'other'

const TEN = RANKS.indexOf('T')

/** `suited_connector` covers touching ranks and one-gappers. AKs counts as a suited ace, JTs as a broadway. */
export function categoryOf(hand: HandClass): HandCategory {
  const { row, col } = cellOf(hand)
  if (row === col) return 'pair'
  const suited = row < col
  const high = Math.min(row, col)
  const low = Math.max(row, col)
  if (high === 0) return suited ? 'suited_ace' : 'offsuit_ace'
  if (low <= TEN) return suited ? 'suited_broadway' : 'offsuit_broadway'
  return suited && low - high <= 2 ? 'suited_connector' : 'other'
}
