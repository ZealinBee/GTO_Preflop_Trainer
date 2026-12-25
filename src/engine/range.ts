import { comboCount, handAt, RANKS, TOTAL_COMBOS, type HandClass } from './cards'

export class RangeSyntaxError extends Error {
  constructor(token: string, why: string) {
    super(`Range "${token}": ${why}`)
    this.name = 'RangeSyntaxError'
  }
}

interface Parsed {
  high: number
  low: number
  kind: 'pair' | 's' | 'o'
}

function parseHand(text: string, token: string): Parsed {
  const high = RANKS.findIndex((r) => r === text[0])
  const low = RANKS.findIndex((r) => r === text[1])
  const suffix = text.slice(2)
  if (high < 0 || low < 0) throw new RangeSyntaxError(token, `"${text}" is not a hand`)
  if (high === low) {
    if (suffix) throw new RangeSyntaxError(token, 'a pair takes no "s" or "o"')
    return { high, low, kind: 'pair' }
  }
  if (suffix !== 's' && suffix !== 'o') throw new RangeSyntaxError(token, `"${text}" needs "s" or "o"`)
  if (high > low) throw new RangeSyntaxError(token, 'write the higher card first')
  return { high, low, kind: suffix }
}

const handOf = (high: number, low: number, kind: Parsed['kind']): HandClass =>
  handAt(kind === 'o' ? { row: low, col: high } : { row: high, col: low })

function expandToken(token: string): HandClass[] {
  const hands: HandClass[] = []

  if (token.includes('-')) {
    const parts = token.split('-')
    if (parts.length !== 2) throw new RangeSyntaxError(token, 'expected two hands')
    const from = parseHand(parts[0] as string, token)
    const to = parseHand(parts[1] as string, token)
    if (from.kind !== to.kind) throw new RangeSyntaxError(token, 'both ends must be the same type')
    if (from.kind !== 'pair' && from.high !== to.high) throw new RangeSyntaxError(token, 'both ends must share the higher card')
    if (from.low > to.low) throw new RangeSyntaxError(token, 'write the stronger hand first')
    for (let i = from.low; i <= to.low; i++) hands.push(handOf(from.kind === 'pair' ? i : from.high, i, from.kind))
    return hands
  }

  const plus = token.endsWith('+')
  const { high, low, kind } = parseHand(plus ? token.slice(0, -1) : token, token)
  if (!plus) return [handOf(high, low, kind)]
  // "55+" climbs to AA. "KTo+" climbs until the kicker sits just below the high card.
  for (let i = kind === 'pair' ? 0 : high + 1; i <= low; i++) hands.push(handOf(kind === 'pair' ? i : high, i, kind))
  return hands
}

/** Reads a range such as "55+, ATs+, A5s-A2s, KQo". An empty string is an empty range. */
export function parseRange(text: string): Set<HandClass> {
  const range = new Set<HandClass>()
  if (text.trim() === '') return range
  for (const raw of text.split(',')) {
    const token = raw.trim()
    if (!token) throw new RangeSyntaxError(text, 'has an empty entry')
    for (const hand of expandToken(token)) {
      if (range.has(hand)) throw new RangeSyntaxError(token, `${hand} is already in this range`)
      range.add(hand)
    }
  }
  return range
}

/** Share of all 1,326 two-card combos, as a percentage. */
export function rangePct(range: Iterable<HandClass>): number {
  let combos = 0
  for (const hand of range) combos += comboCount(hand)
  return (combos / TOTAL_COMBOS) * 100
}
