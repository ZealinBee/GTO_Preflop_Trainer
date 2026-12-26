import { ALL_HANDS, categoryOf, RANKS, type HandCategory, type HandClass, type Rank } from './cards'
import { ACTIONS, actionFor, frequencyOf, type Action, type Chart, type Node, type ProfileId } from './charts'
import type { Position } from './positions'
import type { Spot } from './spots'
import type { HistoryEntry } from './table'

const POSITION_NAMES: Record<Position, string> = {
  UTG: 'UTG', HJ: 'the hijack', CO: 'the cutoff', BTN: 'the button', SB: 'the small blind', BB: 'the big blind',
}
const bare = (p: Position) => POSITION_NAMES[p].replace('the ', '')

/** What a raise is called at each node: "a 3-bet", "it 3-bets", "they 3-bet". */
const RAISE: Record<Node, { noun: string; one: string; many: string }> = {
  unopened: { noun: 'an open', one: 'opens', many: 'open' },
  facing_limp: { noun: 'a raise', one: 'raises', many: 'raise' },
  facing_open: { noun: 'a 3-bet', one: '3-bets', many: '3-bet' },
  facing_open_and_call: { noun: 'a squeeze', one: 'squeezes', many: 'squeeze' },
  facing_open_and_3bet: { noun: 'a 4-bet', one: '4-bets', many: '4-bet' },
  facing_3bet: { noun: 'a 4-bet', one: '4-bets', many: '4-bet' },
  facing_4bet: { noun: 'an all-in', one: 'goes all-in', many: 'go all-in' },
  facing_jam: { noun: 'a raise', one: 'raises', many: 'raise' },
}

const RANK_NAMES: Record<Rank, string> = {
  A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten', '9': 'nine', '8': 'eight', '7': 'seven', '6': 'six',
  '5': 'five', '4': 'four', '3': 'three', '2': 'two',
}

const FROM: Partial<Record<ProfileId, string>> = { nit: ' from a nit', loose_passive: ' from a loose passive player' }
/** Only when the answer was adjusted for this opponent. Adjusted charts carry the profile in their id. */
const fromWhom = (chartId = '') => FROM[chartId.split('@')[1] as ProfileId] ?? ''

type Scene = Pick<Spot, 'node' | 'lineup'> & { chartId?: string }

/** "against a UTG open and a button call" */
function against({ chartId, ...scene }: Scene): string {
  return againstWhat(scene) + fromWhom(chartId)
}

function againstWhat({ node, lineup: { villain, third, limpers = 1 } }: Scene): string {
  const by = (p: Position | undefined, what: string) => `a ${p ? bare(p) : 'missing'} ${what}`
  switch (node) {
    case 'unopened': return 'first in'
    case 'facing_limp': return limpers > 1 ? `against ${limpers} limps` : `against ${by(villain, 'limp')}`
    case 'facing_open': return `against ${by(villain, 'open')}`
    case 'facing_open_and_call': return `against ${by(villain, 'open')} and ${by(third, 'call')}`
    case 'facing_open_and_3bet': return `against ${by(third, 'open')} and ${by(villain, '3-bet')}`
    case 'facing_3bet': return `against ${by(villain, '3-bet')}`
    case 'facing_4bet': return `against ${by(villain, '4-bet')}`
    case 'facing_jam': return `against ${by(villain, 'all-in')}`
  }
}

/** "Big blind against a UTG open" */
export function spotTitle(spot: Scene): string {
  const hero = bare(spot.lineup.hero)
  return `${hero.charAt(0).toUpperCase()}${hero.slice(1)}${spot.node === 'unopened' ? ',' : ''} ${against(spot)}`
}

export const NODE_LABELS: Record<Node, string> = {
  unopened: 'First in',
  facing_limp: 'Facing a limp',
  facing_open: 'Facing an open',
  facing_open_and_call: 'Open and a call',
  facing_open_and_3bet: 'Open and a 3-bet',
  facing_3bet: 'Facing a 3-bet',
  facing_4bet: 'Facing a 4-bet',
  facing_jam: 'Facing an all-in',
}

export const CATEGORY_LABELS: Record<HandCategory, string> = {
  pair: 'Pairs',
  suited_ace: 'Suited aces',
  offsuit_ace: 'Offsuit aces',
  suited_broadway: 'Suited broadways',
  offsuit_broadway: 'Offsuit broadways',
  suited_connector: 'Suited connectors and gappers',
  other: 'Other hands',
}

const joinOr = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`)

/** Names a whole chart, which may cover several seats: "Cutoff or button against a blind 3-bet". */
export function chartTitle({ id, node, hero, villain }: Pick<Chart, 'id' | 'node' | 'hero' | 'villain'>): string {
  const opponent =
    villain.length === 0 || villain.length > 4 ? '' : villain.every((p) => p === 'SB' || p === 'BB') && villain.length === 2
      ? 'blind ' : `${joinOr(villain.map(bare))} `
  const what: Record<Node, string> = {
    unopened: 'first in',
    facing_limp: `against a ${opponent}limp`,
    facing_open: `against ${opponent ? `a ${opponent}open` : 'an open'}`,
    facing_open_and_call: 'against an open and a call',
    facing_open_and_3bet: 'against an open and a 3-bet',
    facing_3bet: `against a ${opponent}3-bet`,
    facing_4bet: `against a ${opponent}4-bet`,
    facing_jam: `against ${opponent ? `a ${opponent}all-in` : 'an all-in'}`,
  }
  const who = hero.length > 4 ? '' : joinOr(hero.map(bare))
  const text = who ? `${who}${node === 'unopened' ? ',' : ''} ${what[node]}` : what[node]
  return text.charAt(0).toUpperCase() + text.slice(1) + fromWhom(id)
}

/** "Raise to 8bb", "Raise to 2.7x their bet", "Fold". */
export function actionText(chart: Chart, action: Action): string {
  if (action !== 'raise') return action.charAt(0).toUpperCase() + action.slice(1)
  switch (chart.raise.kind) {
    case 'total': return `Raise to ${chart.raise.bb}bb`
    case 'multiple': return `Raise to ${chart.raise.times}x their bet`
    case 'allin': return 'Raise all-in'
    case 'none': return 'Raise'
  }
}

/** Hands of the same type and top card, strongest first: every pair, every suited ace, and so on. */
function family(hand: HandClass): { hands: HandClass[]; one: string; many: string } {
  if (categoryOf(hand) === 'pair') {
    return { hands: ALL_HANDS.filter((h) => categoryOf(h) === 'pair'), one: 'pair', many: 'pairs' }
  }
  const suffix = hand.slice(2)
  const name = RANK_NAMES[hand.charAt(0) as Rank]
  // "jack-high", because KJo also holds a jack. Aces need no such help.
  const type = `${suffix === 's' ? 'suited' : 'offsuit'} ${name}`
  return {
    hands: ALL_HANDS.filter((h) => h.charAt(0) === hand.charAt(0) && h.slice(2) === suffix).sort(
      (a, b) => RANKS.indexOf(a.charAt(1) as Rank) - RANKS.indexOf(b.charAt(1) as Rank),
    ),
    one: name === 'ace' ? type : `${type}-high hand`,
    many: name === 'ace' ? `${type}s` : `${type}-high hands`,
  }
}

const joinWords = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

/** States which hands of the same family do something, in one true sentence. */
function familyFact(hand: HandClass, does: (h: HandClass) => boolean, verb: { one: string; many: string }): string {
  const { hands, one, many } = family(hand)
  const runs: HandClass[][] = []
  hands.forEach((h, i) => {
    if (!does(h)) return
    const before = hands[i - 1]
    const run = runs.at(-1)
    if (run && before && run.includes(before)) run.push(h)
    else runs.push([h])
  })
  const first = runs[0]
  if (!first) return `No ${many} ${verb.many} here.`

  const fromTop = first[0] === hands[0]
  if (runs.length === 1 && fromTop) {
    const weakest = first.at(-1) as HandClass
    if (first.length === hands.length) return `All ${many} ${verb.many} here.`
    if (first.length === 1) {
      return weakest === hand ? `It is the only ${one} that ${verb.one}.` : `The only ${one} that ${verb.one} is ${weakest}.`
    }
    return weakest === hand ? `It is the weakest ${one} that ${verb.one}.` : `The weakest ${one} that ${verb.one} is ${weakest}.`
  }
  const parts = runs.map((run, i) => {
    const [top, bottom] = [run[0] as HandClass, run.at(-1) as HandClass]
    if (top === bottom) return top
    return i === 0 && fromTop ? `${bottom}+` : `${top}-${bottom}`
  })
  return `Among ${many}, only ${joinWords(parts)} ${verb.many}.`
}

/**
 * Why the answer is right: `verdict` states it and `detail` puts it in context. Everything it says is read off the chart,
 * so it stays true when the ranges change. `chosen` steers it to the mistake that was made.
 */
export function explain(chart: Chart, spot: Spot, chosen: Action = spot.correct): { verdict: string; detail: string } {
  const { hand, node, lineup, correct } = spot
  if (chart.frequencies) return explainSolver(chart, spot)
  const hero = POSITION_NAMES[lineup.hero]
  const raise = RAISE[node]
  const context = against(spot)
  const is = (...wanted: Action[]) => (h: HandClass) => wanted.includes(actionFor(chart, h))
  const actions = new Set(chart.actions.values())
  const continues = () =>
    node === 'unopened' || chart.defaultAction === 'check'
      ? familyFact(hand, is('raise'), raise)
      : familyFact(hand, is('call', 'raise'), { one: 'continues', many: 'continue' })

  const first: Record<Action, string> = {
    fold: node === 'unopened' ? `${hand} is outside ${hero}'s opening range.` : `${hand} is outside ${hero}'s range ${context}.`,
    check: `${hand} is outside ${hero}'s raising range ${context}, so check for free.`,
    call: `${hand} is a call for ${hero} ${context}.`,
    raise: node === 'unopened' ? `${hand} is in ${hero}'s opening range.` : `${hand} is ${raise.noun} for ${hero} ${context}.`,
  }

  let second: string
  if (chart.reason) {
    second = chart.reason
  } else if (chosen === 'call' && correct !== 'call' && !actions.has('call')) {
    second = node === 'unopened' ? 'This chart never limps. It opens or folds.' : `This chart never calls. It ${raise.one} or folds.`
  } else if (correct === 'raise' || (correct === 'call' && chosen === 'raise')) {
    second = familyFact(hand, is('raise'), raise)
  } else {
    second = continues()
  }
  return { verdict: first[correct], detail: second }
}

/** "Raise 40%, fold 60%", most common first. */
export function mixText(chart: Chart, hand: HandClass): string {
  const parts = ACTIONS.map((action) => ({ action, share: frequencyOf(chart, hand, action) }))
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share)
    // A tiny share would otherwise round down to a puzzling 0%.
    .map(({ action, share }) => `${action} ${share < 0.005 ? 'under 1' : Math.round(share * 100)}%`)
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Solver charts mix actions, so claims about "the weakest hand that raises" would often be false. */
function explainSolver(chart: Chart, spot: Spot): { verdict: string; detail: string } {
  const { hand, node, lineup, correct } = spot
  const where = `${POSITION_NAMES[lineup.hero]}${node === 'unopened' ? ',' : ''} ${against(spot)}`
  const mixed = frequencyOf(chart, hand, correct) < 0.995
  return {
    verdict: mixed ? `${hand} is a mixed hand for ${where}.` : `${hand} is always a ${correct} for ${where}.`,
    detail: mixed ? `${mixText(chart, hand)}.` : 'Your solver set plays it one way.',
  }
}

const did = ({ position, move, committed }: HistoryEntry, raisesBefore: number): string => {
  if (move.type === 'call') return raisesBefore === 0 ? `${position} limped` : `${position} called`
  if (committed === 100) return `${position} went all-in for 100bb`
  return raisesBefore === 0 ? `${position} raised to ${committed}bb` : `${position} ${raisesBefore + 2}-bet to ${committed}bb`
}

/** "You are on the button." */
export const seatLine = (hero: Position): string =>
  hero === 'UTG' ? 'You are UTG.' : `You are ${hero === 'BTN' ? 'on' : 'in'} ${POSITION_NAMES[hero]}.`

/** What hero is responding to, for the line above the buttons. `event` is the part to stress. */
export function situation({ table, lineup: { hero } }: Pick<Spot, 'table' | 'lineup'>): { event: string; rest: string } {
  const lines: { position: Position; text: string }[] = []
  let raises = 0
  for (const entry of table.history) {
    if (entry.move.type === 'fold') continue
    lines.push({ position: entry.position, text: did(entry, raises) })
    if (entry.move.type === 'raise') raises++
  }
  const where = seatLine(hero)
  if (lines.length === 0) return { event: hero === 'UTG' ? 'You act first.' : 'Everyone folded to you.', rest: where }

  const mine = lines.filter((l) => l.position === hero).at(-1)
  if (mine) return { event: `${lines.at(-1)?.text}.`, rest: `${mine.text.replace(hero, 'You')}.` }
  return { event: `${lines.map((l) => l.text).join(', ')}.`, rest: where }
}
