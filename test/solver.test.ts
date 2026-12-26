import { describe, expect, it } from 'vitest'
import { DRILL } from '../src/config'
import { ALL_HANDS } from '../src/engine/cards'
import { actionFor, actionPct, creditFor, gradeFor, type Action, type Frequencies } from '../src/engine/charts'
import { explain } from '../src/engine/explain'
import { NEW_RATING } from '../src/engine/elo'
import { EMPTY_MEMORY } from '../src/engine/memory'
import { createPicker } from '../src/engine/picker'
import { createRng } from '../src/engine/rng'
import { compileSolverSet, findProblems, type SolverSet } from '../src/engine/solver'
import { createSpot, possibleHands } from '../src/engine/spots'
import { charts, data } from './fixtures'
import { HANDOFF_SET } from './records'

const compiled = compileSolverSet(HANDOFF_SET, charts)
const chart = compiled.byId('rfi_BTN')

describe('grading', () => {
  it.each<[string, Action, number, string]>([
    ['K9o', 'raise', 1, 'best'], ['K9o', 'fold', 0, 'mistake'],
    ['K7o', 'fold', 1, 'best'], ['K7o', 'raise', 0.4 / 0.6, 'acceptable'], ['K7o', 'call', 0, 'mistake'],
    ['72o', 'fold', 1, 'best'], // missing, so it always folds
  ])('%s %s', (hand, action, credit, grade) => {
    expect(creditFor(chart, hand, action)).toBeCloseTo(credit)
    expect(gradeFor(creditFor(chart, hand, action))).toBe(grade)
  })
  it.each([[1, 'best'], [0.95, 'best'], [0.94, 'acceptable'], [0.3, 'acceptable'], [0.29, 'mistake'], [0, 'mistake']])('credit %f is %s', (credit, grade) =>
    expect(gradeFor(credit)).toBe(grade))
  it('is all or nothing with simplified charts', () => {
    for (const c of charts.charts) for (const h of ALL_HANDS) for (const a of ['fold', 'call', 'raise'] as const) expect([0, 1]).toContain(creditFor(c, h, a))
  })
  it('weighs range sizes by frequency', () => expect(actionPct(chart, 'raise')).toBeCloseTo(((12 + 12 * 0.4) / 1326) * 100))
})

describe('missing hands', () => {
  it('check in the big blind against a limp', () => {
    const set: SolverSet = { ...HANDOFF_SET, spots: [{ id: 'bb', node: 'facing_limp', hero: ['BB'], villain: ['SB'], raiseTo: 5, hands: { AA: { raise: 1 } } }] }
    expect(findProblems(set, charts)).toEqual([])
    expect(actionFor(compileSolverSet(set, charts).byId('bb'), '72o')).toBe('check')
  })
})

describe('explanations', () => {
  const say = (hand: string) => explain(chart, createSpot(compiled, createRng(1), { chartId: 'rfi_BTN', hand }))
  it('give the mix, and make no claims about the weakest hand', () => {
    expect(say('K7o')).toEqual({ verdict: 'K7o is a mixed hand for the button, first in.', detail: 'Fold 60%, raise 40%.' })
    expect(say('K9o')).toEqual({ verdict: 'K9o is always a raise for the button, first in.', detail: 'Your solver set plays it one way.' })
  })
})

describe('solver sessions', () => {
  it('only ask spots in the set, even a tiny one with a long session', () => {
    for (let seed = 0; seed < 50; seed++) {
      const picker = createPicker(compiled, createRng(seed), { length: 40, memory: EMPTY_MEMORY, rating: NEW_RATING }, DRILL)
      for (let i = 0; i < 40; i++) picker.answer(i % 3 ? 1 : 0)
      expect(picker.spots).toHaveLength(40)
      expect(new Set(picker.spots.map((s) => s.chartId))).toEqual(new Set(['rfi_BTN']))
    }
  })

  it('deal any hand hero sometimes plays that way, and borrow missing sizes from the baseline', () => {
    const threeBet = { id: 'btn_vs_bb', node: 'facing_3bet' as const, hero: ['BTN' as const], villain: ['BB' as const], raiseTo: '2.2x', hands: { K9o: { fold: 1 }, K7o: { fold: 1 } } }
    const set = compileSolverSet({ ...HANDOFF_SET, spots: [...HANDOFF_SET.spots, threeBet] }, charts)
    expect(possibleHands(set, 'facing_3bet', { hero: 'BTN', villain: 'BB' })).toEqual(['K9o', 'K7o'])
    const spot = createSpot(set, createRng(1), { chartId: 'btn_vs_bb' })
    expect(spot.table.seats.BB.committed).toBe(11)
    expect(set.find('facing_open', 'BB', 'BTN')).toBeUndefined()
  })

  it('work with every spot the app knows', () => {
    // The simplified charts, rewritten in the import format with some mixing.
    const spots = data.spots.map((raw) => {
      const base = charts.byId(raw.id)
      const hands: Record<string, Frequencies> = {}
      ALL_HANDS.forEach((h, i) => {
        const action = actionFor(base, h)
        if (action !== base.defaultAction) hands[h] = i % 4 ? { [action]: 1 } : { [action]: 0.7, [base.defaultAction]: 0.3 }
      })
      return { id: raw.id, node: base.node, hero: [...base.hero], villain: [...base.villain], raiseTo: raw.raiseTo, hands }
    })
    const all: SolverSet = { name: 'All', stackBb: 100, spots }
    expect(findProblems(all, charts)).toEqual([])
    const set = compileSolverSet(all, charts)
    const rng = createRng(4)
    for (let i = 0; i < 3000; i++) {
      const spot = createSpot(set, rng)
      const text = Object.values(explain(set.byId(spot.chartId), spot)).join(' ')
      expect(text).not.toMatch(/undefined|NaN/)
      expect(spot.legal.map((l) => l.action)).toContain(spot.correct)
    }
  })
})
