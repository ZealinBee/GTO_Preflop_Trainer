import { describe, expect, it } from 'vitest'
import { HANDS } from '../src/config'
import { classOf, combosOf, type Card } from '../src/engine/cards'
import { actionFor, PROFILE_IDS, type ProfileId } from '../src/engine/charts'
import { explain, situation, spotTitle } from '../src/engine/explain'
import {
  createDealer, dealCards, heroChart, opponentAction, playHand, seatPlayers, type Holdings, type Seating,
} from '../src/engine/hands'
import { replayOf } from '../src/engine/picker'
import { POSITIONS, type Position } from '../src/engine/positions'
import { createRng } from '../src/engine/rng'
import { applyMove, newTable, potOf, STACK_BB, toAct, type Move, type TableState } from '../src/engine/table'
import { charts, profiles } from './fixtures'

/** Gives the named seats these hands and everyone else junk, without reusing a card. */
function holdings(wanted: Partial<Record<Position, string>>): Holdings {
  const used = new Set<string>()
  const key = (c: Card) => c.rank + c.suit
  const take = (hands: string[]) => {
    for (const hand of hands) {
      const combo = combosOf(hand).find((pair) => pair.every((c) => !used.has(key(c))))
      if (combo) {
        combo.forEach((c) => used.add(key(c)))
        return combo
      }
    }
    throw new Error('No cards left')
  }
  const named = POSITIONS.filter((p) => wanted[p]).map((p) => [p, take([wanted[p]!])] as const)
  const rest = POSITIONS.filter((p) => !wanted[p]).map((p) => [p, take(['72o', '83o', '94o', '73o', '84o', '92o'])] as const)
  return Object.fromEntries([...named, ...rest]) as unknown as Holdings
}
const seating = (change: Partial<Record<Position, ProfileId>> = {}): Seating =>
  ({ ...Object.fromEntries(POSITIONS.map((p) => [p, 'regular'])), ...change }) as Seating
const play = (hero: Position, cards: Partial<Record<Position, string>>, who: Partial<Record<Position, ProfileId>> = {}) =>
  playHand(charts, profiles, hero, holdings(cards), seating(who))

describe('playHand', () => {
  it('ends when everyone folds to hero', () => {
    const { spots, final } = play('CO', { CO: 'AKs' })!
    expect(spots.map((s) => [s.node, s.correct])).toEqual([['unopened', 'raise']])
    expect(spots[0]!.part!.ending!.text).toBe('You raised and took down 1.5bb.')
    expect(potOf(final)).toBe(4)
  })

  it('follows hero through a 3-bet and a 4-bet', () => {
    const { spots } = play('CO', { CO: 'QQ', BTN: 'A5s' })!
    expect(spots.map((s) => [s.chartId, s.correct])).toEqual([['rfi_CO', 'raise'], ['CO_vs_BTN_3bet', 'raise']])
    // The button's 8bb and hero's own 2.5bb, plus both blinds.
    expect(spots[1]!.part!.ending!.text).toBe('You 4-bet and took down 12bb.')
  })

  it('goes all the way to an all-in', () => {
    const { spots, final } = play('UTG', { UTG: 'KK', BB: 'AA' })!
    expect(spots.map((s) => s.node)).toEqual(['unopened', 'facing_3bet', 'facing_jam'])
    expect(final.seats.UTG.stack).toBe(0)
    expect(spots.at(-1)!.part!.ending!.text).toBe('You are all-in against BB for a 200.5bb pot.')
  })

  it('stops at the flop when hero calls or is called', () => {
    expect(play('BB', { BB: 'JTs', UTG: 'AA' })!.spots[0]!.part!.ending!.text).toBe('You called and see a flop with 5.5bb in the pot.')
    expect(play('UTG', { UTG: 'AKs', BTN: 'JTs' })!.spots[0]!.part!.ending!.text).toBe('BTN called. You see a flop with 6.5bb in the pot.')
    expect(play('BB', { BB: '72o', CO: '77' }, { CO: 'loose_passive' })!.spots[0]!.part!.ending!.text)
      .toBe('You checked and see a flop with 2.5bb in the pot.')
  })

  it('stops as soon as hero folds', () => {
    const { spots, final } = play('HJ', { HJ: '72o', CO: 'AA' })!
    expect(spots).toHaveLength(1)
    expect(spots[0]!.part!.ending!.text).toBe('You folded.')
    expect(final.history).toHaveLength(2)
  })

  it('throws away hands that reach a spot with no chart', () => {
    // A limp and then a raise in front of hero.
    expect(play('BTN', { UTG: '77', HJ: 'AA', BTN: 'AKs' }, { UTG: 'loose_passive' })).toBeUndefined()
    // Two callers of an open.
    expect(play('SB', { UTG: 'AA', HJ: '88', CO: '99', SB: 'AKs' }, { HJ: 'loose_passive', CO: 'nit' })).toBeUndefined()
    // Hero opens, someone calls, and the big blind 3-bets.
    expect(play('UTG', { UTG: 'AKs', BTN: 'JTs', BB: 'AA' })).toBeUndefined()
  })

  it('adds 1bb for each extra limper', () => {
    const limpers = { UTG: 'loose_passive', HJ: 'loose_passive', CO: 'loose_passive' } as const
    const [spot] = play('BTN', { UTG: '77', HJ: '66', CO: '55', BTN: 'AKs' }, limpers)!.spots
    expect(spot!.legal.at(-1)).toEqual({ action: 'raise', amount: 7 })
    expect(spotTitle(spot!)).toBe('Button against 3 limps')
    expect(situation(spot!).event).toBe('UTG limped, HJ limped, CO limped.')
  })
})

describe('adjusted answers', () => {
  it('depend on who 3-bets', () => {
    // AKs is a 4-bet against a Regular's button 3-bet, but only a call against a nit's.
    const line = (who: ProfileId) => play('CO', { CO: 'AKs', BTN: 'AA' }, { BTN: who })!.spots[1]!
    expect([line('regular').chartId, line('regular').correct]).toEqual(['CO_vs_BTN_3bet', 'raise'])
    expect([line('nit').chartId, line('nit').correct]).toEqual(['CO_vs_BTN_3bet@nit', 'call'])
    expect(line('nit').legal.at(-1)).toEqual({ action: 'raise', amount: 21.5 })
    const { verdict, detail } = explain(charts.byId('CO_vs_BTN_3bet@nit'), line('nit'), 'raise')
    expect(`${verdict} ${detail}`).toBe("AKs is a call for the cutoff against a button 3-bet from a nit. A nit's 3-bet is almost all value.")
    expect(spotTitle(line('nit'))).toBe('Cutoff against a button 3-bet from a nit')
  })

  it('do not change spots without an override', () => {
    const [spot] = play('BB', { BB: 'JTs', UTG: 'AA' }, { UTG: 'nit' })!.spots
    expect(spot!.chartId).toBe('BB_vs_UTG_open')
  })

  it('cover every baseline chart of the node they name', () => {
    expect(charts.all.size).toBe(36 + 2 * (5 + 1 + 1))
    for (const [id, chart] of charts.all) if (id.includes('@')) expect(chart.reason, id).toBeTruthy()
  })
})

describe('opponents', () => {
  const act = (moves: Move[], hand: string, who: ProfileId) => {
    const state = moves.reduce(applyMove, newTable())
    return opponentAction(charts, state, toAct(state)!, hand, profiles[who])
  }
  const open: Move = { type: 'raise', to: 2.5 }
  it.each<[string, Move[], string, ProfileId, string]>([
    ['a nit opens', [], '77', 'nit', 'raise'],
    ['a nit folds', [], '66', 'nit', 'fold'],
    ['a loose passive player raises the best hands', [], 'AKo', 'loose_passive', 'raise'],
    ['a loose passive player limps', [], '66', 'loose_passive', 'call'],
    ['a regular plays the chart', [], '66', 'regular', 'raise'],
    ['a nit 3-bets before calling', [open], 'QQ', 'nit', 'raise'],
    ['a nit calls an open', [open], 'JJ', 'nit', 'call'],
    ['a nit 4-bets', [open, { type: 'raise', to: 8 }], 'KK', 'nit', 'raise'],
    ['a nit never calls a 4-bet', [open, { type: 'raise', to: 8 }, { type: 'raise', to: 21.5 }], 'QQ', 'nit', 'fold'],
    ['a loose passive player calls a 4-bet', [open, { type: 'raise', to: 8 }, { type: 'raise', to: 21.5 }], 'QQ', 'loose_passive', 'call'],
  ])('%s', (_, moves, hand, who, want) => expect(act(moves, hand, who)).toBe(want))

  it('sit down as often as their weight says', () => {
    const rng = createRng(1)
    const seats = Array.from({ length: 5000 }, () => Object.values(seatPlayers(rng, profiles))).flat()
    for (const id of PROFILE_IDS) expect(seats.filter((s) => s === id).length / seats.length).toBeCloseTo(profiles[id].weight, 1)
  })
})

describe('100,000 simulated hands', () => {
  it('finish with no missing chart, illegal action, duplicate card or negative stack', () => {
    const rng = createRng(2026)
    const nodes = new Set<string>()
    let finished = 0
    let dropped = 0
    const check = (ok: boolean, what: string) => {
      if (!ok) throw new Error(what)
    }
    const checkTable = (state: TableState) => {
      const seats = Object.values(state.seats)
      check(seats.every((s) => s.stack >= 0 && s.committed >= 0), 'negative stack')
      check(Math.abs(seats.reduce((n, s) => n + s.stack, 0) + potOf(state) - 6 * STACK_BB) < 1e-6, 'chips appeared or vanished')
      check(seats.every((s) => Number.isInteger(s.committed * 2)), 'a size is not a whole cent')
    }
    while (finished < 100_000) {
      const hero = POSITIONS[finished % 6]!
      const cards = dealCards(rng)
      const all = Object.values(cards).flat()
      check(new Set(all.map((c) => c.rank + c.suit)).size === 12, 'duplicate card')
      // Illegal moves throw inside playHand.
      const played = playHand(charts, profiles, hero, cards, seatPlayers(rng, profiles))
      if (!played) {
        dropped++
        continue
      }
      finished++
      checkTable(played.final)
      const { final, spots } = played
      check(final.seats[hero].folded || final.queue.length === 0, 'the hand stopped early')
      for (const spot of spots) {
        nodes.add(spot.node)
        const chart = charts.all.get(spot.chartId)
        check(chart !== undefined && actionFor(chart, spot.hand) === spot.correct, 'missing chart or wrong answer')
        check(spot.legal.some((l) => l.action === spot.correct), 'the answer has no button')
        check(toAct(spot.table) === hero, 'hero is not to act')
        check(heroChart(charts, spot.table, hero) !== undefined, 'no chart for the decision')
        check(classOf(cards[hero]) === spot.hand, 'wrong hand')
        check(spot.cards[0].rank === spot.hand[0] && spot.cards[1].rank === spot.hand[1], 'lower card shown first')
        spot.part!.leadIn.forEach(checkTable)
      }
      check(spots.every((s, i) => (s.part!.ending !== undefined) === (i === spots.length - 1)), 'ending in the wrong place')
      if (spots.length) check(!/undefined|NaN/.test(spots.at(-1)!.part!.ending!.text), 'broken summary')
    }
    expect(nodes.size).toBe(8)
    expect(dropped / (finished + dropped)).toBeLessThan(0.08)
  }, 120_000)
})

describe('createDealer', () => {
  const session = (seed: number) => {
    const dealer = createDealer(charts, profiles, createRng(seed), 20, HANDS)
    for (let i = 0; i < 20; i++) dealer.answer(1)
    return dealer
  }
  const sessions = Array.from({ length: 200 }, (_, i) => session(i))

  it('fills a session exactly, ending with a finished hand', () => {
    for (const { spots } of sessions) {
      expect(spots).toHaveLength(20)
      expect(spots.at(-1)!.part!.ending).toBeDefined()
      expect(spots.filter((s) => s.correct === 'fold').length).toBeLessThanOrEqual(11)
    }
  })

  it('moves hero one seat each hand', () => {
    for (const { spots } of sessions) {
      const heroes = [...new Map(spots.map((s) => [s.part!.hand, s.lineup.hero])).values()]
      heroes.slice(1).forEach((p, i) => expect(POSITIONS.indexOf(p)).toBe((POSITIONS.indexOf(heroes[i]!) + 5) % 6))
    }
  })

  it('keeps obvious folds and checks rare', () => {
    const all = sessions.flatMap((s) => s.spots.map((spot) => ({ ...spot, alone: s.spots.filter((o) => o.part!.hand === spot.part!.hand).length === 1 })))
    const obvious = all.filter((s) => s.alone && (s.correct === 'fold' || s.correct === 'check') && s.distance >= HANDS.obviousDistance)
    expect(obvious.length / all.length).toBeLessThan(0.15)
    expect(obvious.length).toBeGreaterThan(0)
  })

  it('lets hero act again in about 40% of hands, from every seat', () => {
    const long = new Map<Position, number>()
    let hands = 0
    for (const { spots } of sessions) {
      for (const [i, { part, lineup }] of spots.entries()) {
        if (part!.hand !== spots[i - 1]?.part!.hand) hands++
        // The second decision of a hand, counted once.
        else if (part!.hand !== spots[i - 2]?.part!.hand) long.set(lineup.hero, (long.get(lineup.hero) ?? 0) + 1)
      }
    }
    const share = [...long.values()].reduce((a, b) => a + b) / hands
    expect(share).toBeGreaterThan(0.33)
    expect(share).toBeLessThan(0.47)
    expect(long.size).toBe(POSITIONS.length)
    // Forcing it in the big blind would mean dealing premium hands there most of the time.
    expect(long.get('BB')!).toBeLessThan(long.get('UTG')! / 2)
  })

  it('counts what it throws away', () => {
    const { counts } = sessions[0]!
    expect(counts.dealt).toBe(counts.used + counts.noChart + counts.noDecision + counts.skipped)
  })

  it('is repeatable from a seed, and replays decisions on their own', () => {
    expect(session(3).spots).toEqual(session(3).spots)
    const replay = replayOf(session(3).spots.slice(0, 2))
    expect(replay.spots[0]!.part).toBeUndefined()
    expect(replay.spots[0]!.profiles).toBeDefined()
  })
})
