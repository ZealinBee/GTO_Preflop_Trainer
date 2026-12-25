import { ALL_HANDS, cellOf, type HandClass } from './cards'
import { actionFor, type Chart } from './charts'

/**
 * How far a hand is from one that plays differently. 1 is a borderline hand.
 *
 * Unpaired hands count up/down/left/right steps on the 13x13 grid. Pairs count steps to the next pair.
 * The two are never compared with each other: the grid puts QQ beside QJo and 77 beside 76o, which says
 * nothing about whether either is a close decision.
 *
 * Infinity means no comparable hand plays differently.
 */
export function borderlineDistance(chart: Chart, hand: HandClass): number {
  const from = cellOf(hand)
  const isPair = from.row === from.col
  const action = actionFor(chart, hand)
  let nearest = Infinity
  for (const other of ALL_HANDS) {
    const to = cellOf(other)
    if ((to.row === to.col) !== isPair || actionFor(chart, other) === action) continue
    const across = Math.abs(from.col - to.col)
    nearest = Math.min(nearest, isPair ? across : Math.abs(from.row - to.row) + across)
  }
  return nearest
}
