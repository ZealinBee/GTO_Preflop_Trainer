import { describe, expect, it } from 'vitest'
import { EMPTY_MEMORY, remember, splitId, weakestAreas, weakness, type Memory } from '../src/engine/memory'

const play = (results: [hand: string, credit: number, isReplay?: boolean][], from: Memory = EMPTY_MEMORY) =>
  results.reduce((m, [handClass, credit, isReplay = false]) => remember(m, { chartId: 'rfi_BTN', handClass, credit, isReplay }), from)

describe('missed hands', () => {
  it('need two right answers in a row to clear', () => {
    expect(play([['K9o', 0]]).misses).toEqual({ 'rfi_BTN|K9o': 0 })
    expect(play([['K9o', 0], ['K9o', 1]]).misses).toEqual({ 'rfi_BTN|K9o': 1 })
    expect(play([['K9o', 0], ['K9o', 1], ['K9o', 0], ['K9o', 1]]).misses).toEqual({ 'rfi_BTN|K9o': 1 })
    expect(play([['K9o', 0], ['K9o', 1], ['K9o', 1]]).misses).toEqual({})
  })
  it('are not affected by other hands or by replays', () =>
    expect(play([['K9o', 0], ['A2o', 1], ['K9o', 1, true], ['K9o', 1, true]]).misses).toEqual({ 'rfi_BTN|K9o': 0 }))
  it('wait in line, longest first', () =>
    expect(Object.keys(play([['K9o', 0], ['A2o', 0], ['K9o', 0]]).misses)).toEqual(['rfi_BTN|A2o', 'rfi_BTN|K9o']))
})

describe('skills', () => {
  it('group hands by chart and category, and keep the last 20', () => {
    const memory = play([...Array(15).fill(['A9o', 0]), ...Array(15).fill(['A4o', 1]), ['99', 1]])
    expect(memory.skills['rfi_BTN|offsuit_ace']).toEqual([...Array(5).fill(0), ...Array(15).fill(1)])
    expect(memory.skills['rfi_BTN|pair']).toEqual([1])
  })
  it('measure weakness as the handoff defines it', () => {
    expect(weakness()).toBe(0.5)
    expect(weakness([1, 1, 1, 0])).toBe(1 - 5 / 8)
    expect(weakness([0, 0, 0, 0])).toBe(0.75)
  })
  it('split back into their parts', () => expect(splitId('BB_vs_UTG_open|pair')).toEqual(['BB_vs_UTG_open', 'pair']))
})

describe('weakestAreas', () => {
  const memory: Memory = {
    skills: { 'a|pair': [0, 0], 'b|pair': [0, 1, 0], 'c|suited_ace': [1, 1, 1, 1], 'd|other': [1, 1, 1, 0], 'e|other': [0, 0, 0, 0] },
    misses: {},
  }
  it('ranks what has been tried enough and gone wrong', () =>
    expect(weakestAreas(memory, 5)).toEqual([
      { chartId: 'e', category: 'other', right: 0, total: 4 },
      { chartId: 'b', category: 'pair', right: 1, total: 3 },
      { chartId: 'd', category: 'other', right: 3, total: 4 },
    ]))
})
