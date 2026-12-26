import { ALL_HANDS, cellOf, type HandClass } from './cards'
import { actionFor, type Chart } from './charts'

const CELLS = ALL_HANDS.map(cellOf)

function measure(chart: Chart): Map<HandClass, number> {
  const actions = ALL_HANDS.map((hand) => actionFor(chart, hand))
  return new Map(
    ALL_HANDS.map((hand, i) => {
      const from = CELLS[i]!
      const isPair = from.row === from.col
      let nearest = Infinity
      for (let j = 0; j < CELLS.length; j++) {
        const to = CELLS[j]!
        if (actions[j] === actions[i] || (to.row === to.col) !== isPair) continue
        const across = Math.abs(from.col - to.col)
        const steps = isPair ? across : Math.abs(from.row - to.row) + across
        if (steps < nearest) nearest = steps
      }
      return [hand, nearest]
    }),
  )
}

const measured = new WeakMap<Chart, Map<HandClass, number>>()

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
  let distances = measured.get(chart)
  if (!distances) measured.set(chart, (distances = measure(chart)))
  const distance = distances.get(hand)
  if (distance === undefined) throw new Error(`"${hand}" is not a starting hand`)
  return distance
}
