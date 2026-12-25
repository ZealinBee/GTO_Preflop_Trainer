import { describe, expect, it } from 'vitest'
import { ALL_HANDS, categoryOf, cellOf, classOf, comboCount, combosOf } from '../src/engine/cards'

describe('starting hands', () => {
  it('has 169 distinct hands that add up to 1,326 combos', () => {
    expect(new Set(ALL_HANDS).size).toBe(169)
    expect(ALL_HANDS.reduce((sum, h) => sum + comboCount(h), 0)).toBe(1326)
  })

  it('puts suited hands above the diagonal and offsuit hands below', () => {
    expect(cellOf('AA')).toEqual({ row: 0, col: 0 })
    expect(cellOf('AKs')).toEqual({ row: 0, col: 1 })
    expect(cellOf('AKo')).toEqual({ row: 1, col: 0 })
    expect(cellOf('22')).toEqual({ row: 12, col: 12 })
  })

  it('turns every hand into real cards and back', () => {
    const seen = new Set<string>()
    for (const hand of ALL_HANDS) {
      const combos = combosOf(hand)
      expect(combos).toHaveLength(comboCount(hand))
      for (const [a, b] of combos) {
        expect(classOf([a, b])).toBe(hand)
        expect(classOf([b, a])).toBe(hand)
        seen.add([a.rank + a.suit, b.rank + b.suit].sort().join(''))
      }
    }
    expect(seen.size).toBe(1326)
  })

  it.each([
    ['77', 'pair'], ['AKs', 'suited_ace'], ['A2s', 'suited_ace'], ['A9o', 'offsuit_ace'],
    ['KTs', 'suited_broadway'], ['JTs', 'suited_broadway'], ['QJo', 'offsuit_broadway'],
    ['T9s', 'suited_connector'], ['J9s', 'suited_connector'], ['64s', 'suited_connector'],
    ['K9s', 'other'], ['96s', 'other'], ['98o', 'other'], ['72o', 'other'],
  ])('files %s under %s', (hand, category) => expect(categoryOf(hand)).toBe(category))
})
