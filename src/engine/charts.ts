import { ALL_HANDS, comboCount, TOTAL_COMBOS, type HandClass } from './cards'
import { isPosition, type Position } from './positions'
import { parseRange } from './range'

export const NODES = [
  'unopened',
  'facing_limp',
  'facing_open',
  'facing_open_and_call',
  'facing_open_and_3bet',
  'facing_3bet',
  'facing_4bet',
  'facing_jam',
] as const
export type Node = (typeof NODES)[number]

export const ACTIONS = ['fold', 'check', 'call', 'raise'] as const
export type Action = (typeof ACTIONS)[number]

/** `total` is a total in bb, `multiple` multiplies the bet hero faces, `none` means hero cannot raise. */
export type RaiseSize =
  | { kind: 'total'; bb: number }
  | { kind: 'multiple'; times: number }
  | { kind: 'allin' }
  | { kind: 'none' }

export interface Chart {
  id: string
  node: Node
  hero: readonly Position[]
  villain: readonly Position[]
  raise: RaiseSize
  defaultAction: Action
  /** The best action for all 169 hands. */
  actions: ReadonlyMap<HandClass, Action>
  /** Only in solver charts: how often each action is taken, adding up to 1. */
  frequencies?: ReadonlyMap<HandClass, Frequencies>
  /** Set on a chart adjusted for one type of opponent. Its id is the baseline id, "@" and the profile. */
  profile?: ProfileId
  /** Why the adjusted answers differ from the baseline. */
  reason?: string
}

export type Frequencies = Partial<Record<Action, number>>

export const PROFILE_IDS = ['regular', 'nit', 'loose_passive'] as const
export type ProfileId = (typeof PROFILE_IDS)[number]

/** The JSON shape of one entry in `overrides[]`. */
export interface RawOverride {
  node: string
  villainProfile: string
  actions: Partial<Record<string, string>>
  default: string
  reason: string
}

/** The JSON shape of one entry in `spots[]`. */
export interface RawSpot {
  id: string
  node: string
  hero: string[]
  villain: string[]
  raiseTo: number | string | null
  actions: Partial<Record<string, string>>
  default: string
}

export interface ChartSet {
  /** The baseline charts. */
  charts: readonly Chart[]
  /** Baseline and adjusted charts, by id. */
  all: ReadonlyMap<string, Chart>
  byId(id: string): Chart
  /** The chart to use against this type of opponent, which is often the baseline itself. */
  against(chart: Chart, profile: ProfileId): Chart
  /** The chart for a spot, or undefined when the set has none. Never guesses. */
  find(node: Node, hero: Position, villain?: Position): Chart | undefined
  /** Like `find`, but for the betting before a decision, which is never graded. May use the baseline charts. */
  context(node: Node, hero: Position, villain?: Position): Chart | undefined
}

const oneOf = <T extends string>(list: readonly T[], text: string): text is T => (list as readonly string[]).includes(text)

export function parseRaise(raw: RawSpot['raiseTo'], fail: (why: string) => never): RaiseSize {
  if (raw === null) return { kind: 'none' }
  if (raw === 'allin') return { kind: 'allin' }
  if (typeof raw === 'number') return raw > 0 ? { kind: 'total', bb: raw } : fail(`raiseTo ${raw} is not a size`)
  const times = /^(\d+(?:\.\d+)?)x$/.exec(raw)?.[1]
  return times ? { kind: 'multiple', times: Number(times) } : fail(`raiseTo "${raw}" is not a size`)
}

/** Expands range strings into one action per hand. Rejects a hand listed under two actions. */
export function expandActions(raw: RawSpot['actions'], defaultAction: Action, label: string): Map<HandClass, Action> {
  const actions = new Map<HandClass, Action>()
  for (const [name, text] of Object.entries(raw)) {
    if (!oneOf(ACTIONS, name)) throw new Error(`${label}: "${name}" is not an action`)
    for (const hand of parseRange(text ?? '')) {
      const other = actions.get(hand)
      if (other) throw new Error(`${label}: ${hand} is under both ${other} and ${name}`)
      actions.set(hand, name)
    }
  }
  for (const hand of ALL_HANDS) if (!actions.has(hand)) actions.set(hand, defaultAction)
  return actions
}

function compileChart(raw: RawSpot): Chart {
  const fail = (why: string): never => {
    throw new Error(`Chart ${raw.id}: ${why}`)
  }
  const positions = (list: string[]) => list.map((p) => (isPosition(p) ? p : fail(`"${p}" is not a position`)))
  const node = oneOf(NODES, raw.node) ? raw.node : fail(`"${raw.node}" is not a node`)
  const defaultAction = oneOf(ACTIONS, raw.default) ? raw.default : fail(`"${raw.default}" is not an action`)
  const raise = parseRaise(raw.raiseTo, fail)
  const actions = expandActions(raw.actions, defaultAction, `Chart ${raw.id}`)
  if (raise.kind === 'none' && [...actions.values()].includes('raise')) fail('has raises but no raise size')
  return { id: raw.id, node, hero: positions(raw.hero), villain: positions(raw.villain), raise, defaultAction, actions }
}

function compileOverride(raw: RawOverride, charts: readonly Chart[]): Chart[] {
  const label = `Override ${raw.villainProfile} ${raw.node}`
  const { villainProfile: profile, default: defaultAction } = raw
  if (!oneOf(PROFILE_IDS, profile)) throw new Error(`${label}: "${profile}" is not a profile`)
  if (!oneOf(NODES, raw.node)) throw new Error(`${label}: "${raw.node}" is not a node`)
  if (!oneOf(ACTIONS, defaultAction)) throw new Error(`${label}: "${defaultAction}" is not an action`)
  const actions = expandActions(raw.actions, defaultAction, label)
  return charts
    .filter((c) => c.node === raw.node)
    .map((c) => {
      if (c.raise.kind === 'none' && [...actions.values()].includes('raise')) throw new Error(`${label}: ${c.id} has no raise size`)
      return { ...c, id: `${c.id}@${profile}`, defaultAction, actions, profile, reason: raw.reason }
    })
}

export function compileCharts(spots: readonly RawSpot[], overrides: readonly RawOverride[] = []): ChartSet {
  const charts = spots.map(compileChart)
  return chartSetOf(charts, overrides.flatMap((o) => compileOverride(o, charts)))
}

/** Puts compiled charts together. `background` fills in the betting around spots these charts do not cover. */
export function chartSetOf(charts: readonly Chart[], adjusted: readonly Chart[] = [], background?: ChartSet): ChartSet {
  const everything = [...charts, ...adjusted]
  const ids = new Map(everything.map((c) => [c.id, c]))
  if (ids.size !== everything.length) throw new Error('Two charts share an id')
  const set: ChartSet = {
    charts,
    all: ids,
    context: (node, hero, villain) => set.find(node, hero, villain) ?? background?.find(node, hero, villain),
    against: (chart, profile) => ids.get(`${chart.id}@${profile}`) ?? chart,
    byId(id) {
      const chart = ids.get(id)
      if (!chart) throw new Error(`No chart called "${id}"`)
      return chart
    },
    find(node, hero, villain) {
      const matches = charts.filter(
        (c) => c.node === node && c.hero.includes(hero) && (villain ? c.villain.includes(villain) : c.villain.length === 0),
      )
      if (matches.length > 1) {
        throw new Error(`${matches.map((c) => c.id).join(' and ')} both cover ${node}, ${hero} against ${villain ?? 'nobody'}`)
      }
      return matches[0]
    },
  }
  return set
}

export function actionFor(chart: Chart, hand: HandClass): Action {
  const action = chart.actions.get(hand)
  if (!action) throw new Error(`"${hand}" is not a starting hand`)
  return action
}

export const handsWith = (chart: Chart, action: Action): HandClass[] =>
  ALL_HANDS.filter((hand) => chart.actions.get(hand) === action)

export function frequencyOf(chart: Chart, hand: HandClass, action: Action): number {
  if (chart.frequencies) return chart.frequencies.get(hand)?.[action] ?? 0
  return actionFor(chart, hand) === action ? 1 : 0
}

/** Share of all combos that take an action, as a percentage. */
export const actionPct = (chart: Chart, action: Action): number =>
  (ALL_HANDS.reduce((sum, hand) => sum + comboCount(hand) * frequencyOf(chart, hand, action), 0) / TOTAL_COMBOS) * 100

/** 0 to 1: how often the action is taken, compared with the most common one. Simplified charts give 0 or 1. */
export const creditFor = (chart: Chart, hand: HandClass, action: Action): number =>
  frequencyOf(chart, hand, action) / frequencyOf(chart, hand, actionFor(chart, hand))

export type Grade = 'best' | 'acceptable' | 'mistake'

export const gradeFor = (credit: number): Grade => (credit >= 0.95 ? 'best' : credit >= 0.3 ? 'acceptable' : 'mistake')
