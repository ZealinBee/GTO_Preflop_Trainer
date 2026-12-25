import { describe, expect, it } from 'vitest'
import { DRILL } from '../src/config'
import { createRng } from '../src/engine/rng'
import { createSession } from '../src/engine/session'
import { charts } from './fixtures'

describe('createSession', () => {
  const sessions = Array.from({ length: 200 }, (_, i) => createSession(charts, createRng(i), DRILL.sessionLength, DRILL))

  it('never has too many folds, or the same question twice running', () => {
    for (const spots of sessions) {
      expect(spots).toHaveLength(20)
      expect(spots.filter((s) => s.correct === 'fold').length).toBeLessThanOrEqual(11)
      spots.forEach((s, i) => {
        const last = spots[i - 1]
        expect(last && last.chartId === s.chartId && last.hand === s.hand).toBeFalsy()
      })
    }
  })

  it('is mostly close decisions', () => {
    const all = sessions.flat()
    const share = (test: (d: number) => boolean) => all.filter((s) => test(s.distance)).length / all.length
    expect(share((d) => d === 1)).toBeGreaterThan(0.65)
    expect(share((d) => d === 1)).toBeLessThan(0.8)
    expect(share((d) => d >= 3)).toBeLessThan(0.1)
  })
})
