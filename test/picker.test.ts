import { describe, expect, it } from 'vitest'
import { DRILL } from '../src/config'
import { classOf } from '../src/engine/cards'
import { difficultyOf, NEW_RATING, rate, type Rating } from '../src/engine/elo'
import { EMPTY_MEMORY, questionId, remember, skillId, weakness, type Memory } from '../src/engine/memory'
import { createPicker, replayOf } from '../src/engine/picker'
import { createRng } from '../src/engine/rng'
import type { Spot } from '../src/engine/spots'
import { charts } from './fixtures'

interface Played { spot: Spot; right: boolean; memory: Memory; rating: Rating }

/** Plays sessions back to back, carrying memory and rating over as the app does. */
function simulate(sessions: number, isRight: (spot: Spot, roll: number) => boolean, seed = 1, rating = NEW_RATING) {
  const rng = createRng(seed)
  let memory = EMPTY_MEMORY
  const all: Played[][] = []
  for (let s = 0; s < sessions; s++) {
    const picker = createPicker(charts, rng, { length: DRILL.sessionLength, memory, rating }, DRILL)
    const played: Played[] = []
    for (let i = 0; i < picker.length; i++) {
      const spot = picker.spots[i]!
      const right = isRight(spot, rng.next())
      played.push({ spot, right, memory, rating })
      const credit = right ? 1 : 0
      memory = remember(memory, { chartId: spot.chartId, handClass: spot.hand, credit, isReplay: false })
      rating = rate(rating, { difficulty: difficultyOf(spot.node, Number.isFinite(spot.distance) ? spot.distance : null), credit, isReplay: false })
      picker.answer(credit)
    }
    expect(picker.spots).toHaveLength(DRILL.sessionLength)
    all.push(played)
  }
  return all
}
const idOf = (s: Spot) => questionId(s.chartId, s.hand)
const share = <T>(items: T[], test: (item: T) => boolean) => items.filter(test).length / items.length

describe('the mix over 1,000 decisions', () => {
  // Usually right, and noticeably worse with suited hands.
  const sessions = simulate(50, (spot, roll) => roll < (spot.hand.endsWith('s') ? 0.6 : 0.88))
  const all = sessions.flat()

  it('is about 70% close, 25% fairly close and 5% easy', () => {
    expect(share(all, (p) => p.spot.distance === 1)).toBeGreaterThan(0.62)
    expect(share(all, (p) => p.spot.distance === 1)).toBeLessThan(0.8)
    expect(share(all, (p) => p.spot.distance === 2)).toBeGreaterThan(0.17)
    expect(share(all, (p) => p.spot.distance === 2)).toBeLessThan(0.32)
    expect(share(all, (p) => p.spot.distance > 2)).toBeLessThan(0.1)
  })

  // A little over 40%, because missed hands and chance picks land on weak skills too.
  it('takes about 40% from the weakest skills', () => {
    const weak = share(all.slice(100), ({ spot, memory }) => {
      const id = skillId(spot.chartId, spot.category)
      const ranked = Object.values(memory.skills).map((c) => weakness(c)).sort((a, b) => b - a)
      // Skills never tried also score 0.5, but they are new, not weak.
      return id in memory.skills && weakness(memory.skills[id]) >= Math.max(0.5, ranked[DRILL.weakestSkills - 1] ?? 0)
    })
    expect(weak).toBeGreaterThan(0.33)
    expect(weak).toBeLessThan(0.65)
  })

  it('never has more than 55% folds in a session', () => {
    for (const s of sessions) expect(share(s, (p) => p.spot.correct === 'fold')).toBeLessThanOrEqual(DRILL.maxFoldShare)
    expect(share(all, (p) => p.spot.correct === 'fold')).toBeGreaterThan(0.35)
  })

  it('never asks the same thing twice running, or repeats a hand that was not missed', () => {
    for (const s of sessions)
      s.forEach(({ spot }, i) => {
        if (i > 0) expect(idOf(spot)).not.toBe(idOf(s[i - 1]!.spot))
        const earlier = s.slice(0, i).filter((p) => idOf(p.spot) === idOf(spot))
        if (earlier.length) expect(earlier.at(-1)!.right).toBe(false)
      })
  })

  it('brings a missed hand back after 5 to 10 decisions', () => {
    let returned = 0
    let missed = 0
    for (const s of sessions)
      s.forEach(({ spot, right }, i) => {
        if (right || i + DRILL.returnAfter.max + 1 >= s.length) return
        missed++
        const next = s.findIndex((p, j) => j > i && idOf(p.spot) === idOf(spot))
        if (next < 0) return
        returned++
        expect(next - i - 1).toBeGreaterThanOrEqual(DRILL.returnAfter.min)
      })
    // A few have to wait for the next session, when folds have reached their limit.
    expect(returned / missed).toBeGreaterThan(0.9)
  })

  it('brings unfinished misses into the next session, up to the limit', () => {
    const limit = DRILL.sessionLength * DRILL.maxCarriedShare
    let due = 0
    let asked = 0
    sessions.slice(1).forEach((s) => {
      const waiting = Object.keys(s[0]!.memory.misses).slice(0, limit)
      due += waiting.length
      asked += waiting.filter((id) => s.some((p) => idOf(p.spot) === id)).length
    })
    expect(due).toBeGreaterThan(100)
    expect(asked / due).toBeGreaterThan(0.85)
  })

  it('covers every chart', () => expect(new Set(all.map((p) => p.spot.chartId)).size).toBe(charts.charts.length))
})

describe('createPicker', () => {
  it('leans towards questions near the rating without giving up the mix', () => {
    const near = (rating: number) => {
      const spots = simulate(1, () => true, 3, { elo: rating, count: 100 }).flat()
      return spots.length
    }
    expect(near(1000)).toBe(20)
    // At 1750 the hard nodes match and first-in spots do not, so they come up less often.
    const firstIn = (elo: number) => {
      const spots: Spot[] = []
      for (let seed = 0; seed < 150; seed++) {
        const picker = createPicker(charts, createRng(seed), { length: 20, memory: EMPTY_MEMORY, rating: { elo, count: 100 } }, DRILL)
        spots.push(picker.spots[0]!)
      }
      return share(spots, (s) => s.node === 'unopened')
    }
    expect(firstIn(1800)).toBeLessThan(firstIn(1400))
  })

  it('asks about a clear weakness', () => {
    const skills = Object.fromEntries(
      charts.charts.flatMap((c) =>
        (['pair', 'suited_ace', 'offsuit_ace', 'suited_broadway', 'offsuit_broadway', 'suited_connector', 'other'] as const)
          .map((k) => [skillId(c.id, k), Array(20).fill(c.id === 'rfi_CO' ? 0 : 1)]),
      ),
    )
    const spots: Spot[] = []
    for (let seed = 0; seed < 20; seed++) {
      const picker = createPicker(charts, createRng(seed), { length: 20, memory: { skills, misses: {} }, rating: NEW_RATING }, DRILL)
      for (let i = 0; i < 20; i++) picker.answer(1)
      spots.push(...picker.spots)
    }
    expect(share(spots, (s) => s.chartId === 'rfi_CO')).toBeGreaterThan(0.25)
  })

  it('ignores missed hands from charts that no longer exist', () => {
    const memory = { skills: {}, misses: { 'gone|AA': 0, 'rfi_UTG|ATo': 0 } }
    const picker = createPicker(charts, createRng(1), { length: 20, memory, rating: NEW_RATING }, DRILL)
    for (let i = 0; i < 20; i++) picker.answer(1)
    expect(picker.spots.map(idOf)).toContain('rfi_UTG|ATo')
  })

  it('is repeatable from a seed, and deals real hands', () => {
    const run = () => simulate(3, (_, roll) => roll < 0.7, 42).flat().map((p) => p.spot)
    expect(run()).toEqual(run())
    for (const spot of run()) expect(classOf(spot.cards)).toBe(spot.hand)
  })

  it('replays the given questions in order', () => {
    const spots = simulate(1, () => true).flat().slice(0, 3).map((p) => p.spot)
    const replay = replayOf(spots)
    expect(replay.spots).toHaveLength(1)
    for (let i = 0; i < 3; i++) replay.answer(0)
    expect(replay.spots).toEqual(spots)
  })
})
