import { ALL_HANDS, cellOf, type HandClass } from './cards'
import { actionFor, type Chart } from './charts'

/**
 * Fewest up/down/left/right steps on the 13x13 grid to a hand with a different action.
 * 1 is a borderline hand. Infinity means the whole chart has one action.
 */
export function borderlineDistance(chart: Chart, hand: HandClass): number {
  const from = cellOf(hand)
  const action = actionFor(chart, hand)
  let nearest = Infinity
  for (const other of ALL_HANDS) {
    if (actionFor(chart, other) === action) continue
    const to = cellOf(other)
    nearest = Math.min(nearest, Math.abs(from.row - to.row) + Math.abs(from.col - to.col))
  }
  return nearest
}
