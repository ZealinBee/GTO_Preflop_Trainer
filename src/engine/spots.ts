import { ALL_HANDS, categoryOf, comboCount, dealHand, type Card, type HandCategory, type HandClass } from './cards'
import { actionFor, frequencyOf, type Action, type Chart, type ChartSet, type Node, type ProfileId } from './charts'
import { borderlineDistance } from './distance'
import { actsBefore, POSITIONS, type Position } from './positions'
import type { Rng } from './rng'
import { applyMove, legalActions, newTable, raiseTotal, toAct, type LegalAction, type Move, type TableState } from './table'

/** Who is involved in a spot. `villain` follows the chart file: the player whose raise or limp hero faces. */
export interface Lineup {
  hero: Position
  villain?: Position
  /** In `facing_open_and_call`, the caller. In `facing_open_and_3bet`, the original opener. */
  third?: Position
  /** In `facing_limp`, how many players limped, when more than one. */
  limpers?: number
}

export interface Spot {
  chartId: string
  node: Node
  lineup: Lineup
  hand: HandClass
  cards: [Card, Card]
  category: HandCategory
  distance: number
  /** The table at the moment hero must act. */
  table: TableState
  legal: LegalAction[]
  correct: Action
  /** Who is in each seat. Missing in single spots, where everyone is a Regular. */
  profiles?: Readonly<Record<Position, ProfileId>>
  /** Where this decision sits in a full hand. */
  part?: HandPart
}

/** What to show around one decision of a full hand. */
export interface HandPart {
  /** Which hand of the session this is, from 0. */
  hand: number
  /** The table move by move, from the last thing hero saw up to just before this decision. */
  leadIn: readonly TableState[]
  /** Set on the last decision: how the hand plays out after hero makes the right move. */
  ending?: { frames: readonly TableState[]; text: string }
}

/** Every seating of a chart that can really happen, given acting order. */
export function lineupsFor(chart: Chart): Lineup[] {
  const lineups: Lineup[] = []
  for (const hero of chart.hero) {
    if (chart.node === 'unopened') {
      if (hero !== 'BB') lineups.push({ hero })
      continue
    }
    for (const villain of chart.villain) {
      if (villain === hero) continue
      switch (chart.node) {
        case 'facing_limp':
        case 'facing_open':
        case 'facing_4bet': // hero 3-bet villain's open
          if (actsBefore(villain, hero)) lineups.push({ hero, villain })
          break
        case 'facing_3bet': // villain 3-bet hero's open
        case 'facing_jam': // hero opened, villain 3-bet, hero 4-bet, villain jammed
          if (actsBefore(hero, villain)) lineups.push({ hero, villain })
          break
        case 'facing_open_and_call':
          for (const third of POSITIONS) {
            if (actsBefore(villain, third) && actsBefore(third, hero)) lineups.push({ hero, villain, third })
          }
          break
        case 'facing_open_and_3bet':
          for (const third of POSITIONS) {
            if (actsBefore(third, villain) && actsBefore(villain, hero)) lineups.push({ hero, villain, third })
          }
          break
      }
    }
  }
  return lineups
}

function need(set: ChartSet, node: Node, hero: Position, villain?: Position): Chart {
  const chart = set.context(node, hero, villain)
  if (!chart) throw new Error(`No chart for ${node}, ${hero} against ${villain ?? 'nobody'}`)
  return chart
}

/** The raises and calls that lead to the decision, in order. A chart means "raise to that chart's size". */
type Step = { position: Position; play: 'call' | 'allin' | Chart }

function stepsTo(set: ChartSet, node: Node, { hero, villain, third }: Lineup): Step[] {
  const open = (p: Position): Step => ({ position: p, play: need(set, 'unopened', p) })
  const threeBet = (p: Position, opener: Position): Step => ({ position: p, play: need(set, 'facing_open', p, opener) })
  const fourBet = (p: Position, by: Position): Step => ({ position: p, play: need(set, 'facing_3bet', p, by) })

  if (node === 'unopened') return []
  if (!villain) throw new Error(`${node} needs a villain`)
  switch (node) {
    case 'facing_limp':
      return [{ position: villain, play: 'call' }]
    case 'facing_open':
      return [open(villain)]
    case 'facing_3bet':
      return [open(hero), threeBet(villain, hero)]
    case 'facing_4bet':
      return [open(villain), threeBet(hero, villain), fourBet(villain, hero)]
    case 'facing_jam':
      return [
        open(hero),
        threeBet(villain, hero),
        fourBet(hero, villain),
        { position: villain, play: 'allin' },
      ]
    case 'facing_open_and_call':
      if (!third) throw new Error(`${node} needs a caller`)
      return [open(villain), { position: third, play: 'call' }]
    case 'facing_open_and_3bet':
      if (!third) throw new Error(`${node} needs an opener`)
      return [open(third), threeBet(villain, third)]
  }
}

/** Plays the steps on a fresh table. Everyone without a step folds. Stops when it is hero's decision. */
export function tableFor(set: ChartSet, node: Node, lineup: Lineup): TableState {
  const steps = stepsTo(set, node, lineup)
  let state = newTable()
  for (;;) {
    const position = toAct(state)
    if (!position) throw new Error(`${node}: betting ended before hero's decision`)
    const step = steps[0]
    if (!step && position === lineup.hero) return state

    let move: Move = { type: 'fold' }
    if (step?.position === position) {
      steps.shift()
      if (step.play === 'call') {
        move = { type: 'call' }
      } else {
        const size = step.play === 'allin' ? ({ kind: 'allin' } as const) : step.play.raise
        const to = raiseTotal(state, position, size)
        if (to === undefined) throw new Error(`${node}: no raise size for ${position}`)
        move = { type: 'raise', to }
      }
    } else if (position === lineup.hero) {
      throw new Error(`${node}: hero is asked to act too early`)
    }
    state = applyMove(state, move)
  }
}

/** Hands hero can hold here, given hero's own earlier actions. */
export function possibleHands(set: ChartSet, node: Node, { hero, villain }: Lineup): HandClass[] {
  const past: Chart[] = []
  if (node === 'facing_3bet' || node === 'facing_jam') past.push(need(set, 'unopened', hero))
  if (node === 'facing_jam') past.push(need(set, 'facing_3bet', hero, villain))
  if (node === 'facing_4bet') past.push(need(set, 'facing_open', hero, villain))
  return ALL_HANDS.filter((hand) => past.every((chart) => frequencyOf(chart, hand, 'raise') > 0))
}

export interface SpotChoice {
  chartId?: string
  lineup?: Lineup
  hand?: HandClass
}

/**
 * Builds one single-decision spot. Anything left out of `choice` is random.
 * Random hands follow real card odds. Smarter question choice sits on top of this and passes `choice`.
 */
export function createSpot(set: ChartSet, rng: Rng, choice: SpotChoice = {}): Spot {
  const chart = choice.chartId ? set.byId(choice.chartId) : rng.pick(set.charts)
  const lineups = lineupsFor(chart)
  const { lineup: wanted } = choice
  const lineup = wanted
    ? lineups.find((l) => l.hero === wanted.hero && l.villain === wanted.villain && l.third === wanted.third)
    : rng.pick(lineups)
  if (!lineup) throw new Error(`${chart.id} does not allow that seating`)

  const hands = possibleHands(set, chart.node, lineup)
  if (choice.hand && !hands.includes(choice.hand)) {
    throw new Error(`Hero would not reach ${chart.id} with ${choice.hand}`)
  }
  const hand = choice.hand ?? rng.pick(hands.flatMap((h) => Array<HandClass>(comboCount(h)).fill(h)))

  const table = tableFor(set, chart.node, lineup)
  return {
    chartId: chart.id,
    node: chart.node,
    lineup,
    hand,
    cards: dealHand(hand, rng),
    category: categoryOf(hand),
    distance: borderlineDistance(chart, hand),
    table,
    legal: legalActions(table, lineup.hero, chart.raise),
    correct: actionFor(chart, hand),
  }
}
