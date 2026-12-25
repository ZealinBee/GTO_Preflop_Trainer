import { describe, expect, it } from 'vitest'
import { difficultyOf, NEW_RATING, rate } from '../src/engine/elo'

describe('difficulty', () => {
  it.each([
    ['unopened', 1, 1500], ['unopened', 2, 1250], ['unopened', 3, 1000], ['unopened', 4, 700], ['unopened', 9, 700],
    ['unopened', null, 700], ['facing_limp', 1, 1550], ['facing_open', 1, 1600], ['facing_3bet', 2, 1450],
    ['facing_4bet', 1, 1700], ['facing_jam', 3, 1200], ['facing_open_and_call', 1, 1750], ['facing_open_and_3bet', 4, 950],
  ] as const)('%s at distance %s is %i', (node, distance, want) => expect(difficultyOf(node, distance)).toBe(want))
})

describe('rate', () => {
  const answer = (credit: number, difficulty = 1000, isReplay = false) => ({ credit, difficulty, isReplay })
  it('moves by half of K when the question matches the rating', () => {
    expect(rate(NEW_RATING, answer(1))).toEqual({ elo: 1016, count: 1 })
    expect(rate(NEW_RATING, answer(0))).toEqual({ elo: 984, count: 1 })
  })
  it('expects 1 in 11 against a question 400 harder', () =>
    expect(rate(NEW_RATING, answer(1, 1400)).elo).toBeCloseTo(1000 + 32 * (1 - 1 / 11)))
  it('slows down after 30 decisions', () => {
    expect(rate({ elo: 1000, count: 29 }, answer(1)).elo).toBe(1016)
    expect(rate({ elo: 1000, count: 30 }, answer(1)).elo).toBe(1008)
  })
  it('ignores replays', () => expect(rate({ elo: 1234, count: 7 }, answer(0, 1500, true))).toEqual({ elo: 1234, count: 7 }))
})
