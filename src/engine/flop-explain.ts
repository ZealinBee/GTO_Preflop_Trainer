/** Everything the flop screens say. Built from the solved numbers, so each sentence is true for the hand shown. */
import { FLOPS } from '../config'
import { cardsOf } from './cards'
import { costsOf, howOften, readHand, SIZES, type FlopChoice, type FlopNode, type FlopSet, type FlopSpot, type HandType, type HowOften, type SolvedFlop } from './flop'
import type { LegalAction } from './table'

export const FLOP_NODE_LABELS: Record<FlopNode, string> = {
  facing_bet: 'Facing a bet',
  facing_raise: 'Facing a raise',
  how_often: 'How often to bet',
}
export const FLOP_NODE_TITLES: Record<FlopNode, string> = {
  facing_bet: 'Big blind facing a bet',
  facing_raise: 'Button facing a check-raise',
  how_often: 'How often the button bets',
}
export const HAND_TYPE_LABELS: Record<HandType, string> = {
  strong: 'Two pair or better',
  top: 'Top pair or over',
  pair: 'Lower pair',
  draw: 'Strong draw',
  gutshot: 'Weak draw',
  ace: 'Ace high',
  none: 'Nothing',
}
export const CHOICE_NAMES: Record<FlopChoice, string> = {
  fold: 'Fold', call: 'Call', raise: 'Raise', under_half: 'Under half', over_half: 'Over half', most: 'Most hands',
}
const DID: Record<FlopChoice, string> = {
  fold: 'You folded', call: 'You called', raise: 'You raised', under_half: 'You said under half', over_half: 'You said over half', most: 'You said most hands',
}
const DOING = { fold: 'Folding', call: 'Calling', raise: 'Raising' } as const
const LIMITS: Record<HowOften, string> = { under_half: `below ${FLOPS.oftenLimits[0]}%`, over_half: `${FLOPS.oftenLimits.join(' to ')}%`, most: `above ${FLOPS.oftenLimits[1]}%` }

/** Sizes on screen, to one decimal. */
export const bb = (n: number): string => `${Math.round(n * 10) / 10}bb`
const pct = (n: number): string => `${Math.round(n)}%`
/** "K72", the way players write a flop. */
export const flopName = (id: string): string => cardsOf(id).map((c) => c.rank).join('')

export const limitText = (choice: HowOften): string => LIMITS[choice]
export const didText = (choice: FlopChoice): string => DID[choice]

export function flopLegal(node: Exclude<FlopNode, 'how_often'>): LegalAction[] {
  const round = (n: number) => Math.round(n * 10) / 10
  const [call, raise] = node === 'facing_bet' ? [SIZES.bet, SIZES.raise] : [SIZES.raise - SIZES.bet, SIZES.reraise]
  return [{ action: 'fold' }, { action: 'call', amount: round(call) }, { action: 'raise', amount: round(raise) }]
}

export const potBefore = (node: FlopNode): number =>
  SIZES.pot + (node === 'how_often' ? 0 : SIZES.bet) + (node === 'facing_raise' ? SIZES.raise : 0)

/** What just happened, for the line under the cards. */
export function flopSituation(node: FlopNode): { event: string; rest: string } {
  switch (node) {
    case 'facing_bet': return { event: `The button bets ${bb(SIZES.bet)} into ${bb(SIZES.pot)}.`, rest: 'You called their raise before the flop.' }
    case 'facing_raise': return { event: `The big blind raises to ${bb(SIZES.raise)}.`, rest: `You raised before the flop, then bet ${bb(SIZES.bet)}.` }
    case 'how_often': return { event: 'How often should the button bet?', rest: `Button raised, big blind called, then checked. The bet is ${bb(SIZES.bet)} into ${bb(SIZES.pot)}.` }
  }
}
export const lastMove: Record<FlopNode, string> = {
  facing_bet: `Button bet ${bb(SIZES.bet)}`,
  facing_raise: `Big blind raised to ${bb(SIZES.raise)}`,
  how_often: 'Big blind checked',
}

const sentence = (text: string) => text[0]!.toUpperCase() + text.slice(1) + '.'
const handWords = ({ hand, flop }: FlopSpot) => sentence(readHand(cardsOf(hand), flop.board).words)

/** What the choice made is worth, against folding. After a fold, what the better of the other two would have been worth. */
function worth({ solved }: FlopSpot, chosen: FlopChoice): string {
  const { call, raise } = solved!.value
  const action = chosen === 'call' || chosen === 'raise' ? chosen : call >= raise ? 'call' : 'raise'
  const value = solved!.value[action]
  if (Math.abs(value) <= FLOPS.rightWithin) return `${DOING[action]} and folding are worth about the same.`
  return value > 0 ? `${DOING[action]} earns ${bb(value)} more than folding, on average.` : `${DOING[action]} loses ${bb(-value)}, on average.`
}

/** Shown for a moment after a right answer. */
export const flopVerdict = (spot: FlopSpot, chosen: FlopChoice): string =>
  spot.solved ? `${handWords(spot)} ${worth(spot, chosen)}` : `The button bets ${pct(spot.flop.bets)} of hands here.`

/** Hands with no pair and no strong draw, as a share of what the button bets. */
function emptyBets({ types }: SolvedFlop): number {
  const bet = (only?: HandType[]) => types.how_often.filter((t) => !only || only.includes(t.type)).reduce((sum, t) => sum + (t.share * t.mix.raise) / 100, 0)
  return (100 * bet(['gutshot', 'ace', 'none'])) / bet()
}
/** How often the big blind has at least a pair or a strong draw. */
const hits = ({ types }: SolvedFlop) => types.facing_bet.filter((t) => !['gutshot', 'ace', 'none'].includes(t.type)).reduce((sum, t) => sum + t.share, 0)

/** The paragraph on the sheet. */
export function flopReason(set: FlopSet, spot: FlopSpot, chosen: FlopChoice): string {
  const { flop, solved, node } = spot
  if (!solved) {
    // The flop that is bet most differently, so there is something to compare with.
    const other = [...set.flops.values()].reduce((far, f) => (Math.abs(f.bets - flop.bets) > Math.abs(far.bets - flop.bets) ? f : far), flop)
    const compare = howOften(other.bets) === howOften(flop.bets) ? '' : `, against ${pct(other.bets)} on ${flopName(other.id)}`
    return `The button bets ${pct(flop.bets)} of hands here${compare}. The big blind has a pair, a strong draw or better ${pct(hits(flop))} of the time${compare && `, against ${pct(hits(other))} there`}.`
  }
  const costs = costsOf(solved)
  const context = node === 'facing_bet'
    ? `The button bets ${pct(flop.bets)} of hands here, and ${pct(emptyBets(flop))} of those have no pair or strong draw yet.`
    : `The big blind raises ${pct(flop.types.facing_bet.reduce((sum, t) => sum + (t.share * t.mix.raise) / 100, 0))} of hands here.`
  const cost = costs[chosen as keyof typeof costs]
  const best = spot.correct as keyof typeof DOING
  const compared = cost > FLOPS.rightWithin
    ? `${DOING[chosen as keyof typeof DOING]} is worth ${bb(cost)} less than ${DOING[best].toLowerCase()}, on average.`
    : worth(spot, chosen)
  return `${handWords(spot)} ${context} ${compared}`
}

/** "Call was right", or "Call or raise was right" when both are. */
export function flopHeading(spot: FlopSpot, chosen: FlopChoice, credit: number): string {
  if (credit === 1) return `${CHOICE_NAMES[chosen]} is right`
  if (credit > 0) return 'Close'
  const names = spot.right.map((c, i) => (i ? CHOICE_NAMES[c].toLowerCase() : CHOICE_NAMES[c]))
  return `${names.join(' or ')} was right`
}
