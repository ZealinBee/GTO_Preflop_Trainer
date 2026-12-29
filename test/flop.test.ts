import { describe, expect, it } from 'vitest'
import file from '../data/flops.json' with { type: 'json' }
import { DRILL, FLOPS } from '../src/config'
import { cardsOf } from '../src/engine/cards'
import { NEW_RATING, rate, type Rating } from '../src/engine/elo'
import {
  compileFlops, costsOf, createFlopSpot, FLOP_NODES, flopCredit, heroOf, HOW_OFTEN, howOften, readHand, splitFlopChartId, typeOf, type FlopChoice, type RawFlops,
} from '../src/engine/flop'
import { flopHeading, flopLegal, flopReason, flopVerdict, potBefore } from '../src/engine/flop-explain'
import { createFlopPicker, flopQuestions, replayFlops } from '../src/engine/flop-picker'
import { EMPTY_MEMORY, rememberFlop, splitId } from '../src/engine/memory'
import { createRng } from '../src/engine/rng'
import { decisionSchema } from '../src/sync-schema'
import { decision } from './records'

const flops = compileFlops(file as RawFlops)
const config = { ...DRILL, ...FLOPS }
const questions = flopQuestions(flops, config)
const rng = createRng(1)
const spotFor = (id: string) => {
  const [chartId, hand] = splitId(id)
  const { node, flop } = splitFlopChartId(chartId)
  return createFlopSpot(flops, rng, node, flop, hand)
}
const ACTIONS = ['fold', 'call', 'raise'] as const

describe('readHand', () => {
  it.each([
    ['AsAh', 'Ks7h2d', 'top', 'an overpair'],
    ['KhQh', 'Ks7h2d', 'top', 'top pair'],
    ['AcKs', 'KhQd9d', 'top', 'top pair'],
    ['7s6s', 'Ks7h2d', 'pair', 'a pair of sevens'],
    ['5c5d', 'Ks7h2d', 'pair', 'a pair of fives'],
    ['7s7d', 'Ks7h2d', 'strong', 'a set of sevens'],
    ['Kh7d', 'Ks7h2d', 'strong', 'two pair'],
    ['As5s', 'Ks7h2d', 'ace', 'ace high'],
    ['QsJd', 'Ks7h2d', 'none', 'no pair'],
    // Paired boards: the pair on the board is not yours.
    ['AsQd', 'KhKd6s', 'ace', 'ace high'],
    ['8s8d', 'KhKd6s', 'pair', 'a pair of eights'],
    ['Ks9d', 'KhKd6s', 'strong', 'three kings'],
    ['6h6d', 'KhKd6s', 'strong', 'a full house'],
    ['Ks6h', 'KhKd6s', 'strong', 'a full house'],
    ['KsKc', 'KhKd6s', 'strong', 'four of a kind'],
    // Draws.
    ['Ah5h', 'Th9h8s', 'draw', 'a flush draw'],
    ['AsJd', 'Th9h8s', 'draw', 'a strong straight draw'],
    ['QsJd', 'Th9h8s', 'strong', 'a straight'],
    ['Kd6d', 'Th9h8s', 'gutshot', 'no pair, with a gutshot straight draw'],
    ['AdQd', 'Th9h8s', 'gutshot', 'ace high, with a gutshot straight draw'],
    ['QhJd', 'Ks9h3h', 'gutshot', 'no pair, with a gutshot straight draw'],
    ['Kh6h', 'Th9h8s', 'draw', 'a flush draw and a straight draw'],
    // Three of a suit on the board.
    ['AsKd', 'Qs8s4s', 'draw', 'a flush draw'],
    ['As2s', 'Qs8s4s', 'strong', 'a flush'],
    ['AdKd', 'Qs8s4s', 'ace', 'ace high'],
    // An ace can be low.
    ['Ad3d', '6s5d4s', 'draw', 'a strong straight draw'],
    ['3d2d', '6s5d4s', 'strong', 'a straight'],
    ['As2d', '5h4s3d', 'strong', 'a straight'],
  ])('%s on %s', (hand, board, type, words) => {
    expect(readHand(cardsOf(hand), cardsOf(board))).toEqual({ type, words })
  })
})

describe('the solved flops', () => {
  it('are whole: every hand once, never sharing a card with the flop', () => {
    for (const { id, board, hands } of flops.flops.values()) {
      expect(new Set(board.map((c) => c.rank + c.suit)).size).toBe(3)
      for (const node of ['facing_bet', 'facing_raise'] as const) {
        expect(new Set(hands[node].map((h) => h.hand)).size).toBe(hands[node].length)
        for (const h of hands[node]) {
          for (let i = 0; i < 6; i += 2) expect(h.hand).not.toContain(id.slice(i, i + 2))
          expect(h.play.call + h.play.raise).toBeLessThanOrEqual(101)
        }
      }
    }
  })

  it('agree with themselves wherever a question is asked', () => {
    let left = 0
    for (const { id, hands } of flops.flops.values())
      for (const node of ['facing_bet', 'facing_raise'] as const)
        for (const h of hands[node]) {
          const asked = questions.some((q) => q.node === node && q.flop === id && q.hand === h.hand)
          const often = ACTIONS.filter((a) => h.play[a] >= FLOPS.settledPlay)
          if (asked) for (const a of often) expect(costsOf(h)[a]).toBeLessThanOrEqual(FLOPS.rightWithin)
          else if (h.weight > 100 && often.some((a) => costsOf(h)[a] > FLOPS.rightWithin)) left++
        }
    // Few enough that leaving them out costs nothing.
    expect(left / questions.length).toBeLessThan(0.05)
  })

  it('has the right pots and sizes', () => {
    expect(FLOP_NODES.map((n) => Math.round(potBefore(n) * 10) / 10)).toEqual([7.3, 12.8, 5.5])
    expect(flopLegal('facing_bet')).toEqual([{ action: 'fold' }, { action: 'call', amount: 1.8 }, { action: 'raise', amount: 5.5 }])
    expect(flopLegal('facing_raise')).toEqual([{ action: 'fold' }, { action: 'call', amount: 3.6 }, { action: 'raise', amount: 16.4 }])
  })

  it('refuses a damaged file', () => {
    const [first] = (file as RawFlops).flops
    const broken = { ...first!, facing_bet: { ...first!.facing_bet, call: '1,2' } }
    expect(() => compileFlops({ version: 'x', flops: [broken] })).toThrow('damaged')
  })
})

describe('grading', () => {
  it('goes by what a choice costs', () => {
    const flop = [...flops.flops.values()][0]!
    const solved = { hand: 'x', type: 'pair' as const, weight: 1, play: { fold: 0, call: 100, raise: 0 }, value: { fold: 0, call: 1.19, raise: 1.09 } }
    const credit = (chosen: FlopChoice, value = solved.value) => flopCredit({ flop, solved: { ...solved, value } }, chosen)
    expect(ACTIONS.map((a) => credit(a))).toEqual([0, 1, 1])
    expect(ACTIONS.map((a) => credit(a, { fold: 0, call: 0.3, raise: -1 }))).toEqual([0.5, 1, 0])
    expect(ACTIONS.map((a) => credit(a, { fold: 0, call: -0.26, raise: -0.5 }))).toEqual([1, 0.5, 0])
  })

  it('forgives an answer one step off near the limit', () => {
    const flop = [...flops.flops.values()][0]!
    const credit = (bets: number) => HOW_OFTEN.map((c) => flopCredit({ flop: { ...flop, bets } }, c))
    expect(credit(20)).toEqual([1, 0, 0])
    expect(credit(48)).toEqual([1, 0.5, 0])
    expect(credit(52)).toEqual([0.5, 1, 0])
    expect(credit(58)).toEqual([0, 1, 0])
    expect(credit(65)).toEqual([0, 1, 0.5])
    expect(credit(78)).toEqual([0, 0, 1])
  })

  it('has flops for every answer about how often to bet', () => {
    const answers = [...flops.flops.values()].map((f) => howOften(f.bets))
    for (const choice of HOW_OFTEN) expect(answers.filter((a) => a === choice).length).toBeGreaterThanOrEqual(5)
  })
})

describe('every question', () => {
  it('has a right answer, a mistake to make, and cards that match', () => {
    for (const q of questions) {
      const spot = spotFor(q.id)
      const choices: readonly FlopChoice[] = spot.solved ? ACTIONS : HOW_OFTEN
      const credits = choices.map((c) => flopCredit(spot, c))
      expect(flopCredit(spot, spot.correct)).toBe(1)
      expect(Math.min(...credits)).toBe(0)
      expect(choices.filter((_, i) => credits[i] === 1).sort()).toEqual([...spot.right].sort())
      if (q.fold) expect(spot.right).toEqual(['fold'])
      const shown = [...spot.board, ...(spot.cards ?? [])]
      expect(new Set(shown.map((c) => c.rank + c.suit)).size).toBe(shown.length)
      // Shuffled suits must not change what the hand is.
      if (spot.cards) expect(readHand(spot.cards, spot.board)).toEqual(readHand(cardsOf(q.hand), spot.flop.board))
    }
  })

  it('can be explained and saved', () => {
    for (const q of questions) {
      const spot = spotFor(q.id)
      for (const chosen of spot.solved ? ACTIONS : HOW_OFTEN) {
        const credit = flopCredit(spot, chosen)
        const text = [flopHeading(spot, chosen, credit), flopVerdict(spot, chosen), flopReason(flops, spot, chosen)].join(' ')
        expect(text).not.toMatch(/undefined|NaN|null|-0|\b0bb|  /)
        const saved = decision(1, {
          mode: 'flops', chartId: spot.chartId, handClass: spot.hand, heroPosition: heroOf(spot.node), chosenAction: chosen, correctAction: spot.correct, credit, distance: null, difficulty: spot.difficulty,
        })
        expect(decisionSchema.safeParse(saved).success).toBe(true)
      }
      expect(typeOf(q.hand, q.flop)).toBe(q.type)
    }
  })
})

describe('the mix of questions', () => {
  const sessions = (count: number, right: (roll: number) => boolean, length = 20) => {
    const random = createRng(7)
    let memory = EMPTY_MEMORY
    let rating: Rating = NEW_RATING
    return Array.from({ length: count }, () => {
      const picker = createFlopPicker(flops, random, { length, memory, rating }, config)
      const credits: number[] = []
      for (let i = 0; i < length; i++) {
        const spot = picker.spots[i]!
        const credit = right(random.next()) ? 1 : 0
        credits.push(credit)
        memory = rememberFlop(memory, { chartId: spot.chartId, handClass: spot.hand, credit, isReplay: false })
        rating = rate(rating, { difficulty: spot.difficulty, credit, isReplay: false })
        picker.answer(credit)
      }
      return { spots: picker.spots, credits }
    })
  }
  const played = sessions(100, (roll) => roll < 0.75)

  it('is 60, 20 and 20, with enough folds, in every session', () => {
    for (const { spots } of played) {
      expect(spots).toHaveLength(20)
      const count = (node: string) => spots.filter((s) => s.node === node).length
      expect([count('facing_bet'), count('facing_raise'), count('how_often')]).toEqual([12, 4, 4])
      const hands = spots.filter((s) => s.solved)
      expect(hands.filter((s) => s.right.length === 1 && s.right[0] === 'fold').length / hands.length).toBeGreaterThanOrEqual(0.25)
      spots.slice(1).forEach((s, i) => expect(s.flop.id).not.toBe(spots[i]!.flop.id))
    }
  })

  it('asks a missed question again after 5 to 10 others, and not one that was right', () => {
    let missed = 0
    let returned = 0
    const idOf = (s: { chartId: string; hand: string }) => s.chartId + s.hand
    for (const { spots, credits } of played)
      spots.forEach((spot, i) => {
        const again = spots.findIndex((s, j) => j > i && idOf(s) === idOf(spot))
        if (credits[i] === 1) return again >= 0 && spots.slice(0, i).some((s, j) => idOf(s) === idOf(spot) && credits[j] === 0) ? undefined : expect(again).toBe(-1)
        if (i > 8) return
        missed++
        if (again < 0) return
        returned++
        expect(again - i - 1).toBeGreaterThanOrEqual(DRILL.returnAfter.min)
      })
    // The others wait for the next session, because the plan had no more questions of their kind.
    expect(returned / missed).toBeGreaterThan(0.6)
  })

  it('works at every session length', () => {
    for (const length of [10, 20, 30, 40]) for (const { spots } of sessions(20, () => false, length)) expect(spots).toHaveLength(length)
  })

  it('leans towards weak skills', () => {
    const strong = Object.fromEntries(questions.map((q) => [q.skill, Array<number>(20).fill(1)]))
    const memory = { misses: {}, skills: { ...strong, 'facing_bet|pair': Array<number>(20).fill(0) } }
    const share = (m: typeof EMPTY_MEMORY) => {
      let hits = 0
      for (let seed = 0; seed < 100; seed++) {
        const picker = createFlopPicker(flops, createRng(seed), { length: 20, memory: m, rating: NEW_RATING }, { ...config, weakestSkills: 1 })
        for (let i = 0; i < 20; i++) picker.answer(1)
        hits += picker.spots.filter((s) => s.node === 'facing_bet' && s.solved!.type === 'pair').length
      }
      return hits / 100
    }
    expect(share(memory)).toBeGreaterThan(share({ misses: {}, skills: strong }) + 1)
  })

  it('replays only the mistakes', () => {
    const { spots } = played[0]!
    const replay = replayFlops(spots.slice(0, 2))
    replay.answer(1)
    expect(replay.spots).toEqual(spots.slice(0, 2))
    expect(replay.length).toBe(2)
  })
})

describe('the rating', () => {
  it('does not climb far on guesses alone', () => {
    const random = createRng(3)
    let rating: Rating = { elo: 1000, count: 0 }
    let sum = 0
    for (let s = 0; s < 200; s++) {
      const picker = createFlopPicker(flops, random, { length: 20, memory: EMPTY_MEMORY, rating }, config)
      for (let i = 0; i < 20; i++) {
        const spot = picker.spots[i]!
        const credit = flopCredit(spot, random.pick<FlopChoice>(spot.solved ? ACTIONS : HOW_OFTEN))
        rating = rate(rating, { difficulty: spot.difficulty, credit, isReplay: false })
        picker.answer(credit)
      }
      if (s >= 50) sum += rating.elo
    }
    expect(sum / 150).toBeLessThan(1250)
  })
})
