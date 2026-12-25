import type { Action, RaiseSize } from './charts'
import { POSITIONS, type Position } from './positions'

export const STACK_BB = 100
export const SB_BB = 0.5
export const BB_BB = 1

/** Amounts are in bb, to one decimal place. Rounding stops floating-point drift such as 21.6000001. */
export const roundBb = (amount: number): number => Math.round(amount * 10) / 10

/** Chart multipliers give sizes like 21.6bb, which 1c/2c chips cannot make. One cent is 0.5bb. */
export const roundToChip = (amount: number): number => Math.round(amount * 2) / 2

export interface Seat {
  position: Position
  /** Chips still behind. */
  stack: number
  /** Chips put in the pot this hand, blinds included. */
  committed: number
  folded: boolean
}

export type Move = { type: 'fold' } | { type: 'check' } | { type: 'call' } | { type: 'raise'; to: number }

export interface HistoryEntry {
  position: Position
  move: Move
  /** The player's total commitment after acting. */
  committed: number
}

export interface TableState {
  seats: Readonly<Record<Position, Seat>>
  history: readonly HistoryEntry[]
  /** The highest total commitment, which everyone else must match. */
  currentBet: number
  /** Size of the last full raise, which sets the minimum for the next one. */
  lastRaise: number
  /** Players who still have to act, in order. Empty when preflop betting is over. */
  queue: readonly Position[]
}

export function newTable(): TableState {
  const seat = (position: Position): Seat => {
    const committed = position === 'SB' ? SB_BB : position === 'BB' ? BB_BB : 0
    return { position, committed, stack: roundBb(STACK_BB - committed), folded: false }
  }
  return {
    seats: Object.fromEntries(POSITIONS.map((p) => [p, seat(p)])) as Record<Position, Seat>,
    history: [],
    currentBet: BB_BB,
    lastRaise: BB_BB,
    queue: POSITIONS,
  }
}

export const toAct = (state: TableState): Position | undefined => state.queue[0]

export const potOf = (state: TableState): number =>
  roundBb(POSITIONS.reduce((sum, p) => sum + state.seats[p].committed, 0))

/** What a player must add to continue, capped at their stack. */
export const toCall = (state: TableState, position: Position): number =>
  Math.min(roundBb(state.currentBet - state.seats[position].committed), state.seats[position].stack)

/** Turns a chart's raise size into a total in bb. Undefined when hero cannot raise. */
export function raiseTotal(state: TableState, position: Position, size: RaiseSize): number | undefined {
  const { stack, committed } = state.seats[position]
  const allIn = roundBb(stack + committed)
  if (size.kind === 'none' || allIn <= state.currentBet) return undefined
  if (size.kind === 'allin') return allIn
  if (size.kind === 'multiple') return Math.min(roundToChip(roundBb(state.currentBet * size.times)), allIn)
  // Chart sizes against a limp assume one limper. Each extra limper adds 1bb.
  const limpers = state.history.some((h) => h.move.type === 'raise')
    ? 0
    : state.history.filter((h) => h.move.type === 'call').length
  return Math.min(roundBb(size.bb + Math.max(0, limpers - 1)), allIn)
}

export interface LegalAction {
  action: Action
  /** For a call, the chips hero adds. For a raise, the new total. */
  amount?: number
}

/**
 * The buttons to offer, in fold, check or call, raise order.
 * Folding is left out when checking is free. That is the owner's decision, see DESIGN.md section 11.
 */
export function legalActions(state: TableState, position: Position, size: RaiseSize): LegalAction[] {
  const cost = toCall(state, position)
  const actions: LegalAction[] =
    cost > 0 ? [{ action: 'fold' }, { action: 'call', amount: cost }] : [{ action: 'check' }]
  const total = raiseTotal(state, position, size)
  if (total !== undefined) actions.push({ action: 'raise', amount: total })
  return actions
}

/** Applies one move by the player whose turn it is and returns the new state. Throws if it is illegal. */
export function applyMove(state: TableState, move: Move): TableState {
  const position = toAct(state)
  if (!position) throw new Error('Preflop betting is over')
  const seat = state.seats[position]
  const fail = (why: string): never => {
    throw new Error(`${position} cannot ${move.type}: ${why}`)
  }

  let { currentBet, lastRaise } = state
  let queue = state.queue.slice(1)
  const next: Seat = { ...seat }

  if (move.type === 'fold') {
    next.folded = true
  } else if (move.type === 'check') {
    if (toCall(state, position) > 0) fail('there is a bet to match')
  } else if (move.type === 'call') {
    const cost = toCall(state, position)
    if (cost <= 0) fail('there is nothing to call')
    next.committed = roundBb(seat.committed + cost)
  } else {
    const allIn = roundBb(seat.stack + seat.committed)
    if (move.to > allIn) fail(`${move.to}bb is more than the ${allIn}bb stack`)
    if (move.to <= currentBet) fail(`${move.to}bb does not beat ${currentBet}bb`)
    if (move.to < roundBb(currentBet + lastRaise) && move.to !== allIn) fail(`${move.to}bb is below the minimum raise`)
    next.committed = move.to
    lastRaise = Math.max(lastRaise, roundBb(move.to - currentBet))
    currentBet = move.to
    // Everyone still in with chips behind must respond, starting on the raiser's left.
    const at = POSITIONS.indexOf(position)
    queue = [...POSITIONS.slice(at + 1), ...POSITIONS.slice(0, at)].filter(
      (p) => !state.seats[p].folded && state.seats[p].stack > 0,
    )
  }
  next.stack = roundBb(seat.stack + seat.committed - next.committed)

  const seats = { ...state.seats, [position]: next }
  if (POSITIONS.filter((p) => !seats[p].folded).length === 1) queue = []
  return {
    seats,
    currentBet,
    lastRaise,
    queue,
    history: [...state.history, { position, move, committed: next.committed }],
  }
}
