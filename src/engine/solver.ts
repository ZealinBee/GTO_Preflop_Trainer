import { ALL_HANDS, isHandClass, type HandClass } from './cards'
import {
  ACTIONS, chartSetOf, parseRaise, type Action, type Chart, type ChartSet, type Frequencies, type Node, type RawSpot,
} from './charts'
import type { Position } from './positions'
import { lineupsFor, possibleHands, tableFor } from './spots'
import { applyMove, legalActions, STACK_BB, type Move } from './table'

export interface SolverSpot {
  id: string
  node: Node
  hero: Position[]
  villain: Position[]
  raiseTo: RawSpot['raiseTo']
  hands: Record<HandClass, Frequencies>
}

export interface SolverSet {
  name: string
  stackBb: number
  spots: SolverSpot[]
}

/** What is wrong with an import, and where. */
export interface Problem {
  spot?: string
  hand?: string
  message: string
}

const TOLERANCE = 0.01

/** Saved with every answer graded by a solver set, so the two kinds of history never mix. */
export const solverKey = (id: string): string => `solver:${id}`

/** The big blind checks for free against a limp, so its missing hands check. Everyone else's fold. */
const defaultFor = ({ node, hero }: Pick<SolverSpot, 'node' | 'hero'>): Action =>
  node === 'facing_limp' && hero.includes('BB') ? 'check' : 'fold'

/** On a tie, the more active choice counts as the best one. */
const BEST_FIRST: readonly Action[] = ['raise', 'call', 'check', 'fold']

function compileSpot(spot: SolverSpot): Chart {
  const defaultAction = defaultFor(spot)
  const frequencies = new Map<HandClass, Frequencies>()
  const actions = new Map<HandClass, Action>()
  for (const hand of ALL_HANDS) {
    const given = spot.hands[hand] ?? { [defaultAction]: 1 }
    frequencies.set(hand, given)
    actions.set(hand, BEST_FIRST.reduce((best, a) => ((given[a] ?? 0) > (given[best] ?? 0) ? a : best)))
  }
  return {
    id: spot.id,
    node: spot.node,
    hero: spot.hero,
    villain: spot.villain,
    raise: parseRaise(spot.raiseTo, (why) => {
      throw new Error(`Chart ${spot.id}: ${why}`)
    }),
    defaultAction,
    actions,
    frequencies,
  }
}

/** Only the set's own spots are asked and graded. The baseline supplies sizes for the betting before them. */
export const compileSolverSet = ({ spots }: SolverSet, baseline: ChartSet): ChartSet =>
  chartSetOf(spots.map(compileSpot), [], baseline)

const percent = (n: number) => String(Math.round(n * 1000) / 1000)

function handProblems(spot: SolverSpot): Problem[] {
  const problems: Problem[] = []
  const free = defaultFor(spot) === 'check'
  for (const [hand, frequencies] of Object.entries(spot.hands)) {
    const add = (message: string) => problems.push({ spot: spot.id, hand, message })
    if (!isHandClass(hand)) {
      add('is not a starting hand. Write the higher card first, then "s" or "o", as in "K9o"')
      continue
    }
    const total = ACTIONS.reduce((sum, a) => sum + (frequencies[a] ?? 0), 0)
    if (Math.abs(total - 1) > TOLERANCE) add(`frequencies add up to ${percent(total)} instead of 1`)
    if (free && frequencies.fold) add('folds, but the big blind can check for free here')
    if (!free && frequencies.check) add('checks, but there is a bet to match here')
    if (spot.raiseTo === null && frequencies.raise) add('raises, but the spot has no raiseTo')
  }
  return problems
}

/** Checks everything a schema cannot: totals, seating, and that each size is a legal bet. */
export function findProblems(set: SolverSet, baseline: ChartSet): Problem[] {
  if (set.stackBb !== STACK_BB) return [{ message: `stackBb is ${set.stackBb}, but this app only plays ${STACK_BB}bb deep` }]
  const problems: Problem[] = []
  const seen = new Set<string>()
  const covered = new Map<string, string>()

  for (const spot of set.spots) {
    const add = (message: string) => problems.push({ spot: spot.id, message })
    if (seen.has(spot.id)) add('is used by two spots')
    seen.add(spot.id)
    if (spot.node === 'facing_limp' && spot.hero.includes('BB') && spot.hero.length > 1) {
      add('mixes the big blind with other seats. It can check for free, so it needs its own spot')
    }
    try {
      parseRaise(spot.raiseTo, (why) => {
        throw new Error(why)
      })
    } catch (error) {
      add((error as Error).message)
      continue
    }
    const chart = compileSpot(spot)
    const lineups = lineupsFor(chart)
    if (lineups.length === 0) add('has no seating that can happen in this order')
    for (const { hero, villain } of lineups) {
      const key = `${spot.node} ${hero} ${villain ?? ''}`
      const other = covered.get(key)
      if (other && other !== spot.id) add(`covers the same seats as ${other}`)
      covered.set(key, spot.id)
    }
    problems.push(...handProblems(spot))
  }
  if (problems.length > 0) return problems

  // The set is sound on its own. Now play every spot to its decision and try the raise.
  const compiled = compileSolverSet(set, baseline)
  for (const chart of compiled.charts) {
    const messages = new Set<string>()
    let reachable = false
    for (const lineup of lineupsFor(chart)) {
      try {
        const table = tableFor(compiled, chart.node, lineup)
        const raise = legalActions(table, lineup.hero, chart.raise).find((a) => a.action === 'raise')
        if (raise) applyMove(table, { type: 'raise', to: raise.amount } as Move)
        else if (chart.raise.kind !== 'none') messages.add('has a raise size, but hero cannot raise here')
        reachable ||= possibleHands(compiled, chart.node, lineup).length > 0
      } catch (error) {
        messages.add(`does not work for ${lineup.hero}: ${(error as Error).message}`)
        reachable = true
      }
    }
    if (!reachable) messages.add('can never come up, because no hand gets hero there')
    for (const message of messages) problems.push({ spot: chart.id, message })
  }
  return problems
}
