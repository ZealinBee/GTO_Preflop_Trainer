import { describe, expect, it } from 'vitest'
import { classOf } from '../src/engine/cards'
import { actionFor, type Node } from '../src/engine/charts'
import { actsBefore, POSITIONS } from '../src/engine/positions'
import { createRng } from '../src/engine/rng'
import { createSpot, lineupsFor, possibleHands, tableFor, type Lineup } from '../src/engine/spots'
import { applyMove, legalActions, newTable, potOf, raiseTotal, STACK_BB, toAct, toCall } from '../src/engine/table'
import { charts } from './fixtures'

/** Expected values are worked out by hand from the sizes in the chart file. */
const cases: [string, Node, Lineup, { pot: number; call: number; raise?: number }][] = [
  ['first in from UTG', 'unopened', { hero: 'UTG' }, { pot: 1.5, call: 1, raise: 2.5 }],
  ['first in from the SB', 'unopened', { hero: 'SB' }, { pot: 1.5, call: 0.5, raise: 3 }],
  ['BB against a UTG open', 'facing_open', { hero: 'BB', villain: 'UTG' }, { pot: 4, call: 1.5, raise: 11 }],
  ['BB against an SB open', 'facing_open', { hero: 'BB', villain: 'SB' }, { pot: 4, call: 2, raise: 9 }],
  ['BTN against a CO open', 'facing_open', { hero: 'BTN', villain: 'CO' }, { pot: 4, call: 2.5, raise: 8 }],
  // 11 + 2.5 + the dead 0.5 small blind; 11 x 2.2 = 24.2, rounded to a whole cent
  ['UTG against a BB 3-bet', 'facing_3bet', { hero: 'UTG', villain: 'BB' }, { pot: 14, call: 8.5, raise: 24 }],
  // 8 + 2.5 + both dead blinds; 8 x 2.7 = 21.6
  ['CO against a BTN 3-bet', 'facing_3bet', { hero: 'CO', villain: 'BTN' }, { pot: 12, call: 5.5, raise: 21.5 }],
  ['SB against a BB 3-bet', 'facing_3bet', { hero: 'SB', villain: 'BB' }, { pot: 12, call: 6, raise: 23.5 }],
  ['BB against a UTG 4-bet', 'facing_4bet', { hero: 'BB', villain: 'UTG' }, { pot: 35.5, call: 13, raise: 100 }],
  ['UTG against a BB all-in', 'facing_jam', { hero: 'UTG', villain: 'BB' }, { pot: 124.5, call: 76 }],
  // 2.5 + 8 + 1.5; 8 x 2.4 = 19.2
  ['CO cold against UTG and HJ', 'facing_open_and_3bet', { hero: 'CO', villain: 'HJ', third: 'UTG' }, { pot: 12, call: 8, raise: 19 }],
  ['SB squeeze', 'facing_open_and_call', { hero: 'SB', villain: 'UTG', third: 'BTN' }, { pot: 6.5, call: 2, raise: 13.5 }],
  ['BTN squeeze', 'facing_open_and_call', { hero: 'BTN', villain: 'UTG', third: 'CO' }, { pot: 6.5, call: 2.5, raise: 12 }],
  ['BB against a UTG limp', 'facing_limp', { hero: 'BB', villain: 'UTG' }, { pot: 2.5, call: 0, raise: 5.5 }],
  ['BB against an SB limp', 'facing_limp', { hero: 'BB', villain: 'SB' }, { pot: 2, call: 0, raise: 5.5 }],
  ['HJ against a UTG limp', 'facing_limp', { hero: 'HJ', villain: 'UTG' }, { pot: 2.5, call: 1, raise: 4.5 }],
]

describe('pots and bet sizes', () => {
  it.each(cases)('%s', (_, node, lineup, want) => {
    const table = tableFor(charts, node, lineup)
    const chart = charts.find(node, lineup.hero, lineup.villain)!
    expect(toAct(table)).toBe(lineup.hero)
    expect(potOf(table)).toBe(want.pot)
    expect(toCall(table, lineup.hero)).toBe(want.call)
    expect(raiseTotal(table, lineup.hero, chart.raise)).toBe(want.raise)
  })

  it('adds 1bb for each extra limper', () => {
    let table = newTable()
    for (let i = 0; i < 3; i++) table = applyMove(table, { type: 'call' })
    expect(raiseTotal(table, 'BTN', charts.byId('iso_BTN').raise)).toBe(7)
  })
})

describe('buttons', () => {
  const buttons = (node: Node, lineup: Lineup) =>
    legalActions(tableFor(charts, node, lineup), lineup.hero, charts.find(node, lineup.hero, lineup.villain)!.raise)

  it('offers a call even when the chart never calls', () =>
    expect(buttons('facing_open', { hero: 'SB', villain: 'UTG' })).toEqual([
      { action: 'fold' }, { action: 'call', amount: 2 }, { action: 'raise', amount: 11 },
    ]))
  it('has no fold when checking is free', () =>
    expect(buttons('facing_limp', { hero: 'BB', villain: 'CO' })).toEqual([
      { action: 'check' }, { action: 'raise', amount: 5.5 },
    ]))
  it('has no raise against an all-in', () =>
    expect(buttons('facing_jam', { hero: 'CO', villain: 'BTN' }).map((b) => b.action)).toEqual(['fold', 'call']))
})

describe('applyMove', () => {
  it('refuses illegal moves', () => {
    const start = newTable()
    expect(() => applyMove(start, { type: 'check' })).toThrow()
    expect(() => applyMove(start, { type: 'raise', to: 1.5 })).toThrow(/minimum/)
    expect(() => applyMove(start, { type: 'raise', to: 101 })).toThrow(/stack/)
    const opened = applyMove(start, { type: 'raise', to: 2.5 })
    expect(() => applyMove(opened, { type: 'raise', to: 3.9 })).toThrow(/minimum/)
    expect(() => applyMove(opened, { type: 'raise', to: 4 })).not.toThrow()
  })

  it('ends when everyone folds to the big blind', () => {
    let table = newTable()
    for (let i = 0; i < 5; i++) table = applyMove(table, { type: 'fold' })
    expect(toAct(table)).toBeUndefined()
    expect(() => applyMove(table, { type: 'check' })).toThrow(/over/)
  })

  it('gives the big blind an option after limps, then ends', () => {
    let table = newTable()
    for (let i = 0; i < 5; i++) table = applyMove(table, { type: 'call' })
    expect(toAct(table)).toBe('BB')
    expect(toAct(applyMove(table, { type: 'check' }))).toBeUndefined()
  })

  it('brings the action back to a player who was raised', () => {
    let table = applyMove(newTable(), { type: 'raise', to: 2.5 })
    for (let i = 0; i < 4; i++) table = applyMove(table, { type: 'fold' })
    table = applyMove(table, { type: 'raise', to: 11 })
    expect(table.queue).toEqual(['UTG'])
  })
})

describe('seatings', () => {
  it('gives every chart at least one, all in acting order', () => {
    for (const chart of charts.charts) {
      const lineups = lineupsFor(chart)
      expect(lineups.length, chart.id).toBeGreaterThan(0)
      for (const { hero, villain, third } of lineups) {
        expect(new Set([hero, villain, third].filter(Boolean)).size).toBe(villain ? (third ? 3 : 2) : 1)
        expect(charts.find(chart.node, hero, villain)).toBe(chart)
      }
    }
  })

  it('covers every ordered pair for opens and 3-bets', () => {
    for (const a of POSITIONS)
      for (const b of POSITIONS)
        if (actsBefore(a, b)) {
          expect(charts.find('facing_open', b, a), `${b} against ${a} open`).toBeDefined()
          expect(charts.find('facing_3bet', a, b), `${a} against ${b} 3-bet`).toBeDefined()
        }
  })

  it('leaves at least two possible answers, and some hands, in every seating', () => {
    for (const chart of charts.charts)
      for (const lineup of lineupsFor(chart)) {
        const hands = possibleHands(charts, chart.node, lineup)
        const answers = new Set(hands.map((h) => actionFor(chart, h)))
        expect(answers.size, `${chart.id} ${JSON.stringify(lineup)}`).toBeGreaterThan(1)
      }
  })
})

describe('createSpot', () => {
  it('is repeatable from a seed', () => {
    const run = (seed: number) => {
      const rng = createRng(seed)
      return Array.from({ length: 20 }, () => createSpot(charts, rng))
    }
    expect(run(7)).toEqual(run(7))
    expect(run(7)).not.toEqual(run(8))
  })

  it('only deals hands hero would have played this way', () => {
    // UTG folds A7o first in, and the big blind only calls 76s against a button open.
    expect(() => createSpot(charts, createRng(1), { chartId: 'early_vs_blind_3bet', hand: 'A7o' })).toThrow(/not reach/)
    expect(() =>
      createSpot(charts, createRng(1), { chartId: 'facing_4bet', lineup: { hero: 'BB', villain: 'BTN' }, hand: '76s' }),
    ).toThrow(/not reach/)
    expect(possibleHands(charts, 'facing_jam', { hero: 'UTG', villain: 'HJ' }).sort()).toEqual(['A5s', 'AA', 'AKo', 'AKs', 'KK'])
  })

  it('refuses an impossible seating', () =>
    expect(() =>
      createSpot(charts, createRng(1), { chartId: 'facing_4bet', lineup: { hero: 'UTG', villain: 'BB' } }),
    ).toThrow(/seating/))

  it('holds together over 20,000 random spots', () => {
    const rng = createRng(2026)
    const used = new Set<string>()
    for (let i = 0; i < 20_000; i++) {
      const spot = createSpot(charts, rng)
      const { table, lineup, legal } = spot
      used.add(spot.chartId)
      const seats = Object.values(table.seats)
      const problems = [
        toAct(table) !== lineup.hero && 'hero is not to act',
        classOf(spot.cards) !== spot.hand && 'cards do not match the hand',
        spot.cards[0].rank + spot.cards[0].suit === spot.cards[1].rank + spot.cards[1].suit && 'duplicate card',
        !legal.some((l) => l.action === spot.correct) && 'the answer has no button',
        seats.some((s) => s.stack < 0) && 'negative stack',
        Math.abs(seats.reduce((n, s) => n + s.stack, 0) + potOf(table) - 6 * STACK_BB) > 1e-6 && 'chips appeared or vanished',
        !(spot.distance >= 1) && 'bad distance',
        legal.some((l) => l.amount !== undefined && !Number.isInteger(l.amount * 2)) && 'a size is not a whole cent',
      ].filter(Boolean)
      for (const { action, amount } of legal) {
        const move = action === 'raise' ? { type: action, to: amount! } : { type: action }
        applyMove(table, move as Parameters<typeof applyMove>[1]) // throws if a button is illegal
      }
      if (problems.length) throw new Error(`${spot.chartId} ${spot.hand}: ${problems.join(', ')}`)
    }
    expect(used.size).toBe(charts.charts.length)
  })
})
