import { describe, expect, it } from 'vitest'
import { actionFor, compileCharts, expandActions, handsWith, NODES, type Action, type RawSpot } from '../src/engine/charts'
import { borderlineDistance } from '../src/engine/distance'
import { POSITIONS } from '../src/engine/positions'
import { parseRange, rangePct } from '../src/engine/range'
import { charts, data } from './fixtures'

describe('chart file', () => {
  it.each(data.spots.map((s) => [s.id, s] as const))('%s matches checkPct', (id, spot) => {
    const chart = charts.byId(id)
    expect(Object.keys(spot.checkPct).sort()).toEqual(Object.keys(spot.actions).sort())
    for (const [action, pct] of Object.entries(spot.checkPct)) {
      expect(Math.abs(rangePct(handsWith(chart, action as Action)) - pct), action).toBeLessThanOrEqual(0.1)
    }
  })

  it.each(data.goldenTests.map((t) => [t.spot, t.hand, t.expect] as const))('%s: %s is a %s', (spot, hand, action) =>
    expect(actionFor(charts.byId(spot), hand)).toBe(action),
  )

  it('has overrides that parse with no hand in two actions', () => {
    for (const o of data.overrides) {
      expect(charts.all.get('facing_4bet@nit')?.profile).toBe('nit')
      expect(() => expandActions(o.actions, 'fold', `${o.villainProfile} ${o.node}`)).not.toThrow()
      expect(NODES).toContain(o.node)
      expect(Object.keys(data.profiles)).toContain(o.villainProfile)
    }
  })

  it('has profile ranges that parse', () => {
    for (const [name, profile] of Object.entries(data.profiles)) {
      for (const [key, value] of Object.entries(profile)) {
        if (['seatWeight', 'label', 'behaviour'].includes(key)) continue
        expect(() => parseRange(value as string), `${name}.${key}`).not.toThrow()
      }
    }
  })

  it('never has two charts for the same spot', () => {
    for (const node of NODES)
      for (const hero of POSITIONS)
        for (const villain of [undefined, ...POSITIONS]) expect(() => charts.find(node, hero, villain)).not.toThrow()
  })
})

describe('compileCharts', () => {
  const spot: RawSpot = {
    id: 'x', node: 'unopened', hero: ['BTN'], villain: [], raiseTo: 2.5, actions: { raise: 'QQ+' }, default: 'fold',
  }
  it.each([
    ['a hand in two actions', { actions: { raise: 'QQ+', call: 'KK' } }],
    ['an unknown node', { node: 'river' }],
    ['an unknown position', { hero: ['MP'] }],
    ['an unknown action', { actions: { shove: 'AA' } }],
    ['a bad size', { raiseTo: 'big' }],
    ['raises without a size', { raiseTo: null }],
  ])('rejects %s', (_, change) => expect(() => compileCharts([{ ...spot, ...change }])).toThrow(/x/))

  it('rejects a repeated id', () => expect(() => compileCharts([spot, spot])).toThrow())
  it('returns nothing when a chart is missing', () =>
    expect(compileCharts([spot]).find('unopened', 'CO')).toBeUndefined())
})

describe('borderlineDistance', () => {
  // UTG opens 55+, A2s+ and ATo+, among others.
  it.each([
    ['ATo', 1], ['A9o', 1], ['A8o', 2], ['A7o', 3], // straight down the ace column
    ['55', 1], ['44', 1], ['22', 3], // pairs step to the next pair
    ['QQ', 8], ['AA', 10], // the nearest pair that folds is 44
    ['QJo', 1], // KJo opens, one column to the left
    ['76o', 6], // four up and two left to T9s, because the pairs beside it do not count
  ])('rfi_UTG: %s is %i away', (hand, distance) =>
    expect(borderlineDistance(charts.byId('rfi_UTG'), hand)).toBe(distance),
  )

  it('is infinite when every pair plays the same way', () =>
    expect(borderlineDistance(charts.byId('rfi_CO'), '22')).toBe(Infinity))

  it('is infinite when the chart has one action', () => {
    const [only] = compileCharts([
      { id: 'all', node: 'unopened', hero: ['BTN'], villain: [], raiseTo: 2.5, actions: {}, default: 'fold' },
    ]).charts
    expect(borderlineDistance(only!, 'AA')).toBe(Infinity)
  })
})
