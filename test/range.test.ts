import { describe, expect, it } from 'vitest'
import { parseRange, rangePct } from '../src/engine/range'

const list = (text: string) => [...parseRange(text)].sort()

describe('parseRange', () => {
  it.each([
    ['QQ+', ['AA', 'KK', 'QQ']],
    ['ATs+', ['AJs', 'AKs', 'AQs', 'ATs']],
    ['KTo+', ['KJo', 'KQo', 'KTo']],
    ['AKs+', ['AKs']],
    ['JJ-99', ['99', 'JJ', 'TT']],
    ['A5s-A2s', ['A2s', 'A3s', 'A4s', 'A5s']],
    ['K9s', ['K9s']],
    ['QQ, AKo', ['AKo', 'QQ']],
    ['', []],
  ])('reads "%s"', (text, hands) => expect(list(text)).toEqual(hands))

  it('counts 55+ as every pair from 55 to AA', () => expect(parseRange('55+').size).toBe(10))

  it.each(['AK', 'KAs', 'AAs', 'A1s', 'AKx', '99-JJ', 'A5s-K2s', 'A5s-A2o', 'AA-KK-QQ', 'AA,,KK', 'QQ+, KK', 'hello'])(
    'rejects "%s"',
    (text) => expect(() => parseRange(text)).toThrow(),
  )

  it('measures the share of all combos', () => {
    expect(rangePct(parseRange('AA'))).toBeCloseTo((6 / 1326) * 100)
    expect(rangePct(parseRange('22+'))).toBeCloseTo((78 / 1326) * 100)
  })
})
