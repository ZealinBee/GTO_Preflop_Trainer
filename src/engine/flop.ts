import { FLOPS } from '../config'
import { cardsOf, RANKS, SUITS, type Card } from './cards'
import type { Action } from './charts'
import type { Position } from './positions'
import type { Rng } from './rng'

/** The three things a flop question can ask. All are button against big blind, after a raise and a call. */
export const FLOP_NODES = ['facing_bet', 'facing_raise', 'how_often'] as const
export type FlopNode = (typeof FLOP_NODES)[number]
export type HandNode = Exclude<FlopNode, 'how_often'>

export const HOW_OFTEN = ['under_half', 'over_half', 'most'] as const
export type HowOften = (typeof HOW_OFTEN)[number]
export type FlopChoice = Extract<Action, 'fold' | 'call' | 'raise'> | HowOften
export const FLOP_ACTIONS = ['fold', 'call', 'raise'] as const
type FlopAction = (typeof FLOP_ACTIONS)[number]

/** Best to worst. */
export const HAND_TYPES = ['strong', 'top', 'pair', 'draw', 'gutshot', 'ace', 'none'] as const
export type HandType = (typeof HAND_TYPES)[number]

/** Bet sizes the solver used, in bb. */
export const SIZES = { pot: 5.5, stack: 97.5, bet: 1.82, raise: 5.46, reraise: 16.38 } as const

const HERO: Record<FlopNode, Position> = { facing_bet: 'BB', facing_raise: 'BTN', how_often: 'BTN' }

/** Ace is 14. */
const valueOf = ({ rank }: Card) => 14 - RANKS.indexOf(rank)

const makesStraight = (values: readonly number[]) => {
  const have = new Set(values)
  // An ace also counts as a one.
  if (have.has(14)) have.add(1)
  return [...have].some((low) => [1, 2, 3, 4].every((n) => have.has(low + n)))
}

interface Reading {
  type: HandType
  /** In words that fit after "You have". */
  words: string
}

const PLURAL: Record<number, string> = {
  14: 'aces', 13: 'kings', 12: 'queens', 11: 'jacks', 10: 'tens', 9: 'nines', 8: 'eights',
  7: 'sevens', 6: 'sixes', 5: 'fives', 4: 'fours', 3: 'threes', 2: 'twos',
}

/** What two cards make on a flop. Pairs and three of a kind only count when one of the two cards is part of them. */
export function readHand(hand: readonly Card[], board: readonly Card[]): Reading {
  const mine = hand.map(valueOf)
  const theirs = board.map(valueOf)
  const all = [...mine, ...theirs]
  const count = (value: number) => all.filter((v) => v === value).length
  const pocket = mine[0] === mine[1]
  const paired = [...new Set(mine)].filter((v) => count(v) >= 2)
  const best = paired.toSorted((a, b) => count(b) - count(a) || b - a)[0]
  const boardPair = theirs.find((v) => count(v) >= 2 && !mine.includes(v))
  const suited = (n: number) => hand.some(({ suit }) => [...hand, ...board].filter((c) => c.suit === suit).length === n)

  const strong = (words: string): Reading => ({ type: 'strong', words })
  if (best && count(best) === 4) return strong('four of a kind')
  if (best && count(best) === 3 && (paired.length === 2 || boardPair)) return strong('a full house')
  if (suited(5)) return strong('a flush')
  if (makesStraight(all)) return strong('a straight')
  if (best && count(best) === 3) return strong(pocket ? `a set of ${PLURAL[best]}` : `three ${PLURAL[best]}`)
  if (paired.length === 2) return strong('two pair')

  const flushDraw = suited(4)
  const fills = Array.from({ length: 13 }, (_, i) => i + 2).filter((v) => makesStraight([...all, v])).length
  const draw = flushDraw && fills > 0
    ? 'a flush draw and a straight draw'
    : flushDraw ? 'a flush draw' : fills > 1 ? 'a strong straight draw' : fills === 1 ? 'a gutshot straight draw' : undefined

  if (best) {
    const top = best >= Math.max(...theirs)
    const words = top ? (pocket ? 'an overpair' : 'top pair') : `a pair of ${PLURAL[best]}`
    return { type: top ? 'top' : 'pair', words: draw ? `${words} and ${draw}` : words }
  }
  const type = flushDraw || fills > 1 ? 'draw' : fills === 1 ? 'gutshot' : mine.includes(14) ? 'ace' : 'none'
  const words = mine.includes(14) ? 'ace high' : 'no pair'
  return { type, words: draw ? (type === 'draw' ? draw : `${words}, with ${draw}`) : words }
}

/** Both are part of the id saved with every answer, so what was asked can be worked out from it later. */
export const flopChartId = (node: FlopNode, flop: string): string => `${node}:${flop}`
export function splitFlopChartId(id: string): { node: FlopNode; flop: string } {
  const [node, flop] = id.split(':')
  if (!FLOP_NODES.includes(node as FlopNode) || !flop) throw new Error(`"${id}" is not a flop question`)
  return { node: node as FlopNode, flop }
}
/** Stands in for a hand in questions about the whole range. */
export const ANY_HAND = 'any'

export const typeOf = (hand: string, flop: string): HandType | typeof ANY_HAND =>
  hand === ANY_HAND ? ANY_HAND : readHand(cardsOf(hand), cardsOf(flop)).type

/** The file, with lists packed into text to keep it small. */
export interface RawFlops {
  version: string
  flops: {
    id: string
    first: { hands: string; weight: string; bet: string }
    facing_bet: RawNode
    facing_raise: RawNode
  }[]
}
interface RawNode {
  hands: string
  weight: string
  call: string
  raise: string
  callValue: string
  raiseValue: string
}

export interface SolvedHand {
  hand: string
  type: HandType
  /** How often this hand gets here, compared with the others. */
  weight: number
  /** Percent. */
  play: Record<FlopAction, number>
  /** In bb, with folding at 0. */
  value: Record<FlopAction, number>
}

export type Mix = Record<FlopAction, number>
export interface TypeMix {
  type: HandType
  /** Percent of the time each action is taken. For the button's first move, a bet is under `raise` and a check under `fold`. */
  mix: Mix
  /** Percent of all hands that are this type. */
  share: number
}

export interface SolvedFlop {
  id: string
  board: Card[]
  /** How often the button bets, in percent. */
  bets: number
  hands: Record<HandNode, SolvedHand[]>
  types: Record<FlopNode, TypeMix[]>
}

export interface FlopSet {
  version: string
  flops: ReadonlyMap<string, SolvedFlop>
}

const numbers = (text: string) => text.split(',').map(Number)

function typeMixes(hands: { type: HandType; weight: number; play: Mix }[]): TypeMix[] {
  const total = hands.reduce((sum, h) => sum + h.weight, 0)
  return HAND_TYPES.flatMap((type) => {
    const mine = hands.filter((h) => h.type === type)
    const weight = mine.reduce((sum, h) => sum + h.weight, 0)
    if (weight === 0) return []
    const average = (a: FlopAction) => mine.reduce((sum, h) => sum + h.weight * h.play[a], 0) / weight
    return [{ type, share: (100 * weight) / total, mix: { fold: average('fold'), call: average('call'), raise: average('raise') } }]
  })
}

/** Unpacks the file, and refuses it if the lists do not line up. */
export function compileFlops({ version, flops }: RawFlops): FlopSet {
  const compiled = flops.map(({ id, first, ...nodes }): SolvedFlop => {
    const board = cardsOf(id)
    const split = (name: string, text: string, lists: number[][]) => {
      const hands = text.match(/.{4}/g) ?? []
      if (hands.length === 0 || lists.some((l) => l.length !== hands.length || l.some(Number.isNaN))) throw new Error(`Flop ${id}: ${name} is damaged`)
      return hands.map((hand) => ({ hand, type: readHand(cardsOf(hand), board).type }))
    }
    const solved = (node: HandNode): SolvedHand[] => {
      const raw = nodes[node]
      const [weight, call, raise, callValue, raiseValue] = [raw.weight, raw.call, raw.raise, raw.callValue, raw.raiseValue].map(numbers) as [number[], number[], number[], number[], number[]]
      return split(node, raw.hands, [weight, call, raise, callValue, raiseValue]).map((h, i) => ({
        ...h,
        weight: weight[i]!,
        play: { fold: Math.max(100 - call[i]! - raise[i]!, 0), call: call[i]!, raise: raise[i]! },
        value: { fold: 0, call: callValue[i]! / 100, raise: raiseValue[i]! / 100 },
      }))
    }
    const [weight, bet] = [numbers(first.weight), numbers(first.bet)]
    const opening = split('first', first.hands, [weight, bet]).map((h, i) => ({ ...h, weight: weight[i]!, play: { fold: 100 - bet[i]!, call: 0, raise: bet[i]! } }))
    const hands = { facing_bet: solved('facing_bet'), facing_raise: solved('facing_raise') }
    const how_often = typeMixes(opening)
    return {
      id,
      board,
      bets: how_often.reduce((sum, t) => sum + (t.share * t.mix.raise) / 100, 0),
      hands,
      types: { how_often, facing_bet: typeMixes(hands.facing_bet), facing_raise: typeMixes(hands.facing_raise) },
    }
  })
  return { version, flops: new Map(compiled.map((f) => [f.id, f])) }
}

/** What each choice costs compared with the best one, in bb. Never negative. */
export function costsOf({ value }: SolvedHand): Record<FlopAction, number> {
  const best = Math.max(value.fold, value.call, value.raise)
  // Rounded, so 0.1 written as 0.09999 still counts as 0.1.
  const cost = (a: FlopAction) => Math.round((best - value[a]) * 100) / 100
  return { fold: cost('fold'), call: cost('call'), raise: cost('raise') }
}

export function howOften(bets: number): HowOften {
  const [low, high] = FLOPS.oftenLimits
  return bets < low ? 'under_half' : bets <= high ? 'over_half' : 'most'
}

/** One question, with everything needed to grade and explain it. */
export interface FlopSpot {
  node: FlopNode
  flop: SolvedFlop
  chartId: string
  /** In the suits the solver used, or `any`. */
  hand: string
  /** The solved hand. Missing when the question is about the whole range. */
  solved?: SolvedHand
  /** As dealt on screen. The suits are shuffled, which changes nothing about the answer. */
  board: Card[]
  cards?: [Card, Card]
  /** The best choice. */
  correct: FlopChoice
  /** Every choice that counts as right, the best one first. */
  right: FlopChoice[]
  difficulty: number
}

/** The cheapest choice that is not right, in bb. */
export function gapOf(solved: SolvedHand): number {
  return Math.min(...Object.values(costsOf(solved)).filter((c) => c > FLOPS.rightWithin))
}

export function flopDifficulty(node: FlopNode, solved?: SolvedHand): number {
  if (!solved) return FLOPS.oftenDifficulty
  const { elo } = FLOPS.difficulty.find((d) => gapOf(solved) <= d.gap) ?? FLOPS.difficulty.at(-1)!
  const guessable = Object.values(costsOf(solved)).filter((c) => c <= FLOPS.rightWithin).length > 1
  return elo - (guessable ? FLOPS.twoRightDiscount : 0) + (node === 'facing_raise' ? FLOPS.facingRaiseExtra : 0)
}

export const heroOf = (node: FlopNode): Position => HERO[node]

/** Between 0 and 1, on the same scale as the charts. */
export function flopCredit({ flop, solved }: Pick<FlopSpot, 'flop' | 'solved'>, chosen: FlopChoice): number {
  if (!solved) {
    const right = howOften(flop.bets)
    if (chosen === right) return 1
    const near = FLOPS.oftenLimits.some((limit, i) => {
      const sides: HowOften[] = [HOW_OFTEN[i]!, HOW_OFTEN[i + 1]!]
      return Math.abs(flop.bets - limit) <= FLOPS.oftenLeeway && sides.includes(right) && sides.includes(chosen as HowOften)
    })
    return near ? FLOPS.closeCredit : 0
  }
  const cost = costsOf(solved)[chosen as FlopAction]
  return cost <= FLOPS.rightWithin ? 1 : cost <= FLOPS.closeWithin ? FLOPS.closeCredit : 0
}

export function createFlopSpot(set: FlopSet, rng: Rng, node: FlopNode, flopId: string, hand: string): FlopSpot {
  const flop = set.flops.get(flopId)
  if (!flop) throw new Error(`No flop ${flopId}`)
  const suits = [...SUITS]
  for (let i = suits.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[suits[i], suits[j]] = [suits[j]!, suits[i]!]
  }
  const deal = (cards: Card[]) => cards.map(({ rank, suit }) => ({ rank, suit: suits[SUITS.indexOf(suit)]! }))
  const base = { node, flop, chartId: flopChartId(node, flopId), hand, board: deal(flop.board) }
  if (node === 'how_often') {
    const correct = howOften(flop.bets)
    return { ...base, correct, right: [correct], difficulty: flopDifficulty(node) }
  }
  const solved = flop.hands[node].find((h) => h.hand === hand)
  if (!solved) throw new Error(`No hand ${hand} on ${flopId}`)
  const costs = costsOf(solved)
  // On a tie, the more active choice comes first, as with the charts.
  const right = (['raise', 'call', 'fold'] as const).filter((a) => costs[a] <= FLOPS.rightWithin).toSorted((a, b) => costs[a] - costs[b])
  return {
    ...base,
    solved,
    cards: deal(cardsOf(hand)) as [Card, Card],
    correct: right[0]!,
    right,
    difficulty: flopDifficulty(node, solved),
  }
}
