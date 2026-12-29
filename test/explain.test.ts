import { describe, expect, it } from 'vitest'
import { ALL_HANDS, RANKS, type HandClass } from '../src/engine/cards'
import { actionFor, type Action } from '../src/engine/charts'
import { actionText, chartTitle, explain, situation, spotTitle } from '../src/engine/explain'
import { createRng } from '../src/engine/rng'
import { createSpot, lineupsFor, possibleHands, type Lineup } from '../src/engine/spots'
import { charts } from './fixtures'

const why = (chartId: string, lineup: Lineup, hand: string, chosen?: Action) => {
  const spot = createSpot(charts, createRng(1), { chartId, lineup, hand })
  const { verdict, detail } = explain(charts.byId(chartId), spot, chosen)
  return `${verdict} ${detail}`
}
const BB_UTG: Lineup = { hero: 'BB', villain: 'UTG' }

describe('explain', () => {
  it.each<[string, Lineup, string, Action | undefined, string]>([
    ['BB_vs_UTG_open', BB_UTG, 'A9o', 'call', "A9o is outside the big blind's range against a UTG open. The weakest offsuit ace that continues is AJo."],
    ['BB_vs_UTG_open', BB_UTG, 'AQs', 'call', 'AQs is a 3-bet for the big blind against a UTG open. Among suited aces, only AQs+ and A5s-A4s 3-bet.'],
    ['BB_vs_UTG_open', BB_UTG, 'AQo', 'raise', 'AQo is a call for the big blind against a UTG open. The only offsuit ace that 3-bets is AKo.'],
    ['BB_vs_UTG_open', BB_UTG, '22', 'fold', '22 is a call for the big blind against a UTG open. All pairs continue here.'],
    ['BB_vs_CO_open', { hero: 'BB', villain: 'CO' }, 'JTo', 'fold', 'JTo is a call for the big blind against a cutoff open. It is the only offsuit jack-high hand that continues.'],
    ['rfi_UTG', { hero: 'UTG' }, 'A9o', 'raise', "A9o is outside UTG's opening range. The weakest offsuit ace that opens is ATo."],
    ['rfi_UTG', { hero: 'UTG' }, '55', undefined, "55 is in UTG's opening range. It is the weakest pair that opens."],
    ['rfi_UTG', { hero: 'UTG' }, 'KQo', 'call', "KQo is in UTG's opening range. This chart never limps. It opens or folds."],
    ['SB_vs_UTG_open', { hero: 'SB', villain: 'UTG' }, 'QJs', 'call', "QJs is outside the small blind's range against a UTG open. This chart never calls. It 3-bets or folds."],
    ['iso_BB', { hero: 'BB', villain: 'CO' }, '72o', 'raise', "72o is outside the big blind's raising range against a cutoff limp, so check for free. No offsuit seven-high hands raise here."],
    ['facing_4bet', BB_UTG, 'KK', 'call', 'KK is an all-in for the big blind against a UTG 4-bet. It is the weakest pair that goes all-in.'],
    ['squeeze_SB', { hero: 'SB', villain: 'UTG', third: 'BTN' }, '99', 'raise', "99 is outside the small blind's range against a UTG open and a button call. The weakest pair that continues is TT."],
  ])('%s %j %s', (chart, lineup, hand, chosen, text) => expect(why(chart, lineup, hand, chosen)).toBe(text))

  it('only makes true claims, for every hand, seating and answer', () => {
    const rank = (h: HandClass) => RANKS.indexOf(h[1] as (typeof RANKS)[number])
    let checked = 0
    for (const chart of charts.charts)
      for (const lineup of lineupsFor(chart))
        for (const hand of possibleHands(charts, chart.node, lineup))
          for (const { action } of createSpot(charts, createRng(1), { chartId: chart.id, lineup, hand }).legal) {
            const text = why(chart.id, lineup, hand, action)
            const isPair = hand.length === 2
            const family = ALL_HANDS.filter((h) => (isPair ? h.length === 2 : h[0] === hand[0] && h[2] === hand[2] && h.length === 3))
            const does = (h: HandClass) => {
              const a = actionFor(chart, h)
              return /continues?\b/.test(text) ? a === 'call' || a === 'raise' : a === 'raise'
            }
            const doing = family.filter(does)
            const claim = (/(weakest|only) [a-z -]+ that .* is (\w+)\./.exec(text)?.[2] ?? (/It is the (weakest|only)/.test(text) ? hand : undefined))
            if (claim) {
              expect(does(claim), text).toBe(true)
              expect(doing.every((h) => rank(h) <= rank(claim)), text).toBe(true)
              if (/only/.test(text)) expect(doing, text).toEqual([claim])
              checked++
            }
            if (/ No /.test(text)) expect(doing, text).toEqual([])
            if (/All /.test(text)) expect(doing, text).toEqual(family)
            if (/never (calls|limps)/.test(text)) expect([...chart.actions.values()], text).not.toContain('call')
            expect(text).not.toMatch(/undefined|missing/)
          }
    expect(checked).toBeGreaterThan(1000)
  }, 30_000)
})

describe('chart names', () => {
  it.each([
    ['rfi_BTN', 'Button, first in'], ['rfi_UTG', 'UTG, first in'], ['BB_vs_UTG_open', 'Big blind against a UTG open'],
    ['early_vs_ip_3bet', 'UTG or hijack against a hijack, cutoff or button 3-bet'],
    ['late_vs_blind_3bet', 'Cutoff or button against a blind 3-bet'], ['SB_vs_BB_3bet', 'Small blind against a big blind 3-bet'],
    ['facing_4bet', 'Against a 4-bet'], ['facing_5bet_jam', 'Against an all-in'], ['squeeze_SB', 'Small blind against an open and a call'],
    ['iso_early', 'Hijack or cutoff against a limp'],
  ])('%s', (id, title) => expect(chartTitle(charts.byId(id))).toBe(title))

  it('gives sizes', () => {
    expect(actionText(charts.byId('rfi_BTN'), 'raise')).toBe('Raise to 2.5bb')
    expect(actionText(charts.byId('SB_vs_BB_3bet'), 'raise')).toBe('Raise to 2.6x their bet')
    expect(actionText(charts.byId('facing_4bet'), 'raise')).toBe('Raise all-in')
    expect(actionText(charts.byId('iso_BB'), 'check')).toBe('Check')
  })
})

describe('situation', () => {
  const line = (chartId: string, lineup: Lineup) => {
    const { event, rest } = situation(createSpot(charts, createRng(1), { chartId, lineup }))
    return `${event} ${rest}`
  }
  it.each<[string, Lineup, string]>([
    ['rfi_UTG', { hero: 'UTG' }, 'You act first. You are UTG.'],
    ['rfi_BTN', { hero: 'BTN' }, 'Everyone folded to you. You are on the button.'],
    ['iso_BB_vs_SB', { hero: 'BB', villain: 'SB' }, 'SB limped. You are in the big blind.'],
    ['BB_vs_UTG_open', BB_UTG, 'UTG raised to 2.5bb. You are in the big blind.'],
    ['squeeze_SB', { hero: 'SB', villain: 'UTG', third: 'BTN' }, 'UTG raised to 2.5bb, BTN called. You are in the small blind.'],
    ['cold_vs_open_3bet', { hero: 'CO', villain: 'HJ', third: 'UTG' }, 'UTG raised to 2.5bb, HJ 3-bet to 8bb. You are in the cutoff.'],
    ['early_vs_blind_3bet', { hero: 'UTG', villain: 'BB' }, 'BB 3-bet to 11bb. You raised to 2.5bb.'],
    ['facing_4bet', BB_UTG, 'UTG 4-bet to 24bb. You 3-bet to 11bb.'],
    ['facing_5bet_jam', { hero: 'UTG', villain: 'BB' }, 'BB went all-in for 100bb. You 4-bet to 24bb.'],
  ])('%s %j', (chart, lineup, text) => expect(line(chart, lineup)).toBe(text))

  it('titles a spot', () => {
    expect(spotTitle({ node: 'facing_open', lineup: BB_UTG })).toBe('Big blind against a UTG open')
    expect(spotTitle({ node: 'unopened', lineup: { hero: 'BTN' } })).toBe('Button, first in')
  })
})
