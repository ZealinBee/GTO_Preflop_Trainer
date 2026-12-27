import { categoryOf, classOf, RANKS, SUITS, type Card, type HandClass } from './cards'
import { actionFor, PROFILE_IDS, type Action, type Chart, type ChartSet, type ProfileId } from './charts'
import { borderlineDistance } from './distance'
import type { SpotSource } from './picker'
import { POSITIONS, type Position } from './positions'
import type { Profile } from './profiles'
import type { Rng } from './rng'
import type { Lineup, Spot } from './spots'
import {
  applyMove, legalActions, newTable, potOf, raiseTotal, toAct, toCall, type HistoryEntry, type Move, type TableState,
} from './table'

/** The betting so far, sorted by what kind of move each one was. */
interface Story {
  raises: HistoryEntry[]
  limps: HistoryEntry[]
  /** Calls of a raise. */
  calls: HistoryEntry[]
}

function storyOf(state: TableState): Story {
  const story: Story = { raises: [], limps: [], calls: [] }
  for (const entry of state.history) {
    if (entry.move.type === 'raise') story.raises.push(entry)
    if (entry.move.type === 'call') (story.raises.length ? story.calls : story.limps).push(entry)
  }
  return story
}

const hasActed = (state: TableState, p: Position) => state.history.some((h) => h.position === p)

/**
 * The chart for hero's decision, or undefined when no chart was made for this exact sequence.
 * Strict on purpose: a caller or a limper that a chart does not mention changes the right answer,
 * so those hands are thrown away instead of being graded with the nearest chart.
 */
export function heroChart(set: ChartSet, state: TableState, hero: Position): { chart: Chart; lineup: Lineup } | undefined {
  const { raises, limps, calls } = storyOf(state)
  const acted = hasActed(state, hero)
  const [open, threeBet, fourBet, jam] = raises.map((r) => r.position)
  const pick = (node: Chart['node'], lineup: Lineup) => {
    const chart = set.find(node, hero, lineup.villain)
    return chart && { chart, lineup }
  }

  if (!open) {
    if (acted) return undefined
    const [first] = limps
    if (!first) return pick('unopened', { hero })
    return pick('facing_limp', { hero, villain: first.position, ...(limps.length > 1 && { limpers: limps.length }) })
  }
  if (limps.length > 0) return undefined
  if (!threeBet) {
    if (acted) return undefined
    const [caller] = calls
    if (!caller) return pick('facing_open', { hero, villain: open })
    return calls.length === 1 ? pick('facing_open_and_call', { hero, villain: open, third: caller.position }) : undefined
  }
  if (calls.length > 0) return undefined
  if (!fourBet) {
    if (hero === open) return pick('facing_3bet', { hero, villain: threeBet })
    return acted ? undefined : pick('facing_open_and_3bet', { hero, villain: threeBet, third: open })
  }
  if (!jam) return hero === threeBet ? pick('facing_4bet', { hero, villain: fourBet }) : undefined
  return hero === fourBet ? pick('facing_jam', { hero, villain: jam }) : undefined
}

/**
 * The baseline chart closest to an opponent's decision. Looser than `heroChart`, because this only
 * decides how an opponent behaves and is never used to mark an answer.
 */
function opponentChart(set: ChartSet, state: TableState, p: Position): Chart | undefined {
  const { raises, limps, calls } = storyOf(state)
  const acted = hasActed(state, p)
  const last = raises.at(-1)?.position
  if (!last) return limps[0] ? set.find('facing_limp', p, limps[0].position) : set.find('unopened', p)
  if (raises.length === 1) {
    if (acted) return undefined
    return (calls.length > 0 ? set.find('facing_open_and_call', p, last) : undefined) ?? set.find('facing_open', p, last)
  }
  const raisedBefore = raises.at(-2)?.position === p
  if (raises.length === 2) return acted ? (raisedBefore ? set.find('facing_3bet', p, last) : undefined) : set.find('facing_open_and_3bet', p, last)
  if (!raisedBefore) return undefined
  return set.find(raises.length === 3 ? 'facing_4bet' : 'facing_jam', p, last)
}

/** What an opponent does with their real cards. The most aggressive range is checked first. */
export function opponentAction(set: ChartSet, state: TableState, p: Position, hand: HandClass, { ranges }: Profile): Action {
  const passive: Action = toCall(state, p) > 0 ? 'fold' : 'check'
  if (!ranges) {
    const chart = opponentChart(set, state, p)
    return chart ? actionFor(chart, hand) : passive
  }
  const { raises } = storyOf(state)
  const choose = (raise: ReadonlySet<HandClass> | undefined, call: ReadonlySet<HandClass>): Action =>
    raise?.has(hand) ? 'raise' : call.has(hand) && passive === 'fold' ? 'call' : passive
  switch (raises.length) {
    case 0: return choose(ranges.open, ranges.limp)
    case 1: return hasActed(state, p) ? choose(undefined, ranges.limpCallIso) : choose(ranges.threeBet, ranges.callOpen)
    case 2: return choose(ranges.fourBet, ranges.callThreeBet)
    case 3: return choose(ranges.jam, ranges.callFourBet)
    default: return choose(undefined, ranges.callJam)
  }
}

/** Turns an action into a move, using the size from the matching baseline chart. Undefined when there is none. */
function moveFor(action: Action, state: TableState, p: Position, chart: Chart | undefined): Move | undefined {
  if (action !== 'raise') return { type: action }
  const to = chart && raiseTotal(state, p, chart.raise)
  // A fixed chart size can fall below the minimum after an unusual sequence, which hero has no chart for either.
  const least = Math.min(state.currentBet + state.lastRaise, 100)
  return to === undefined || to < least ? undefined : { type: 'raise', to }
}

const DECK: readonly Card[] = RANKS.flatMap((rank) => SUITS.map((suit) => ({ rank, suit })))

export type Holdings = Readonly<Record<Position, readonly [Card, Card]>>
export type Seating = Readonly<Record<Position, ProfileId>>

/** Shuffles as far as needed and gives everyone two cards from the same deck. */
export function dealCards(rng: Rng): Holdings {
  const deck = [...DECK]
  const draw = () => {
    const i = rng.int(deck.length)
    const card = deck[i] as Card
    deck[i] = deck.at(-1) as Card
    deck.pop()
    return card
  }
  return Object.fromEntries(POSITIONS.map((p) => [p, [draw(), draw()]])) as unknown as Holdings
}

export function seatPlayers(rng: Rng, profiles: Record<ProfileId, Profile>): Seating {
  const total = PROFILE_IDS.reduce((sum, id) => sum + profiles[id].weight, 0)
  const one = (): ProfileId => {
    let roll = rng.next() * total
    for (const id of PROFILE_IDS) {
      roll -= profiles[id].weight
      if (roll < 0) return id
    }
    return 'regular'
  }
  return Object.fromEntries(POSITIONS.map((p) => [p, one()])) as Seating
}

export interface PlayedHand {
  spots: Spot[]
  final: TableState
}

/**
 * Plays a hand to the end of preflop with hero always making the right move.
 * Returns undefined when hero would face a decision that has no chart.
 */
export function playHand(
  set: ChartSet,
  profiles: Record<ProfileId, Profile>,
  hero: Position,
  cards: Holdings,
  seating: Seating,
  number = 0,
): PlayedHand | undefined {
  const hand = classOf(cards[hero])
  // Higher card first, the way the hand is written.
  const [a, b] = cards[hero]
  const shown: [Card, Card] = RANKS.indexOf(a.rank) <= RANKS.indexOf(b.rank) ? [a, b] : [b, a]
  const spots: Spot[] = []
  let state = newTable()
  /** Table states since hero last acted. */
  let frames: TableState[] = [state]

  for (let p = toAct(state); p; p = toAct(state)) {
    let move: Move | undefined
    if (p === hero) {
      const found = heroChart(set, state, hero)
      if (!found) return undefined
      const { lineup } = found
      const chart = lineup.villain ? set.against(found.chart, seating[lineup.villain]) : found.chart
      const correct = actionFor(chart, hand)
      spots.push({
        chartId: chart.id,
        node: chart.node,
        lineup,
        hand,
        cards: shown,
        category: categoryOf(hand),
        distance: borderlineDistance(chart, hand),
        table: state,
        legal: legalActions(state, hero, chart.raise),
        correct,
        profiles: seating,
        part: { hand: number, leadIn: frames.slice(0, -1) },
      })
      move = moveFor(correct, state, hero, chart)
      frames = []
    } else {
      const action = opponentAction(set, state, p, classOf(cards[p]), profiles[seating[p]])
      move = moveFor(action, state, p, action === 'raise' ? opponentChart(set, state, p) : undefined)
    }
    if (!move) return undefined
    state = applyMove(state, move)
    frames.push(state)
    if (state.seats[hero].folded) break
  }

  const last = spots.at(-1)
  if (last?.part) last.part = { ...last.part, ending: { frames, text: outcomeOf(state, hero) } }
  return { spots, final: state }
}

/** One line on how the hand ended, without saying who would have won. */
export function outcomeOf(state: TableState, hero: Position): string {
  if (state.seats[hero].folded) return 'You folded.'
  const { raises } = storyOf(state)
  const others = POSITIONS.filter((p) => p !== hero && !state.seats[p].folded)
  const pot = potOf(state)

  if (others.length === 0) {
    const mine = state.history.findLast((h) => h.position === hero && h.move.type === 'raise')
    if (!mine) return 'Everyone folded to you.'
    const before = state.history.slice(0, state.history.indexOf(mine))
    // What was in the middle when hero raised. Later folds add nothing to it.
    const already = before.findLast((h) => h.position === hero)?.committed ?? (hero === 'SB' ? 0.5 : hero === 'BB' ? 1 : 0)
    const won = Math.round((pot - mine.committed + already) * 10) / 10
    const level = before.filter((h) => h.move.type === 'raise').length
    const how = mine.committed === 100 ? 'went all-in' : level === 0 ? 'raised' : `${level + 2}-bet`
    return `You ${how} and took down ${won}bb.`
  }

  const callers = others.length === 1 ? others[0] : `${others.length} players`
  if (state.currentBet === 100) return `You are all-in against ${callers} for a ${pot}bb pot.`
  const where = `see a flop with ${pot}bb in the pot`
  if (raises.at(-1)?.position === hero) return `${callers} called. You ${where}.`
  const mine = state.history.findLast((h) => h.position === hero)
  return `You ${mine?.move.type === 'check' ? 'checked' : 'called'} and ${where}.`
}

export interface DealerConfig {
  obviousDistance: number
  keepObvious: number
  maxFoldShare: number
  actAgainShare: number
  actAgainDeals: number
}

/** How many deals were needed, to keep an eye on what is thrown away. */
export interface DealCounts {
  dealt: number
  used: number
  /** Hero would have faced a decision with no chart. */
  noChart: number
  /** Everyone folded before hero had anything to do. */
  noDecision: number
  /** Skipped on purpose: an obvious fold or check, one fold too many, only one decision when more were wanted, or too long for what is left of the session. */
  skipped: number
}

export interface Dealer extends SpotSource {
  readonly counts: Readonly<DealCounts>
}

/** Deals full hands, moving hero one seat each hand as the button passes. Every hand is played ahead before it is shown. */
export function createDealer(
  set: ChartSet,
  profiles: Record<ProfileId, Profile>,
  rng: Rng,
  length: number,
  config: DealerConfig,
): Dealer {
  const counts: DealCounts = { dealt: 0, used: 0, noChart: 0, noDecision: 0, skipped: 0 }
  const maxFolds = Math.floor(length * config.maxFoldShare)
  const spots: Spot[] = []
  let queue: Spot[] = []
  let seat = rng.int(POSITIONS.length)
  let folds = 0

  function wanted(hand: Spot[]): boolean {
    if (hand.length > length - spots.length) return false
    const [first] = hand
    const endsInFold = hand.at(-1)?.correct === 'fold'
    if (endsInFold && folds >= maxFolds) return false
    const passive = endsInFold || first?.correct === 'check'
    const obvious = hand.length === 1 && passive && (first?.distance ?? 0) >= config.obviousDistance
    return !obvious || rng.next() < config.keepObvious
  }

  function nextHand(): Spot[] {
    const hero = POSITIONS[seat] as Position
    // At a real table hero rarely acts twice, so some hands are dealt until that happens.
    const lookFor = rng.next() < config.actAgainShare && length - spots.length > 1 ? config.actAgainDeals : 0
    for (let deals = 0; ; deals++) {
      counts.dealt++
      const played = playHand(set, profiles, hero, dealCards(rng), seatPlayers(rng, profiles), counts.used)
      if (!played) counts.noChart++
      else if (played.spots.length === 0) counts.noDecision++
      else if ((deals < lookFor && played.spots.length === 1) || !wanted(played.spots)) counts.skipped++
      else {
        counts.used++
        seat = (seat + POSITIONS.length - 1) % POSITIONS.length
        if (played.spots.at(-1)?.correct === 'fold') folds++
        return played.spots
      }
    }
  }

  function show(): void {
    if (queue.length === 0) queue = nextHand()
    spots.push(queue.shift() as Spot)
  }

  show()
  return {
    length,
    spots,
    counts,
    answer() {
      if (spots.length < length) show()
    },
  }
}
