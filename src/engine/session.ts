import type { HandClass } from './cards'
import { actionFor, type ChartSet } from './charts'
import { borderlineDistance } from './distance'
import type { Rng } from './rng'
import { createSpot, lineupsFor, possibleHands, type Spot } from './spots'

export interface SessionMix {
  distanceMix: { near: number; middle: number; far: number }
  maxFoldShare: number
}

type Band = keyof SessionMix['distanceMix']
const bandOf = (distance: number): Band => (distance <= 1 ? 'near' : distance === 2 ? 'middle' : 'far')

/** Picks a band by weight, looking only at bands that have hands in them. */
function pickBand(rng: Rng, weights: SessionMix['distanceMix'], bands: ReadonlyMap<Band, HandClass[]>): HandClass[] {
  const open = [...bands].filter(([, hands]) => hands.length > 0)
  let roll = rng.next() * open.reduce((sum, [band]) => sum + weights[band], 0)
  for (const [band, hands] of open) {
    roll -= weights[band]
    if (roll < 0) return hands
  }
  const last = open.at(-1)
  if (!last) throw new Error('There are no hands to choose from')
  return last[1]
}

/**
 * Questions for one session: mostly close decisions, not too many folds, never the same one twice running.
 * Weak spots, Elo matching and returning misses are milestone 4.
 */
export function createSession(set: ChartSet, rng: Rng, length: number, mix: SessionMix): Spot[] {
  const spots: Spot[] = []
  let folds = 0
  while (spots.length < length) {
    const chart = rng.pick(set.charts)
    const lineup = rng.pick(lineupsFor(chart))
    const last = spots.at(-1)
    const foldsAllowed = folds + 1 <= Math.floor(length * mix.maxFoldShare)

    const bands = new Map<Band, HandClass[]>([['near', []], ['middle', []], ['far', []]])
    for (const hand of possibleHands(set, chart.node, lineup)) {
      if (last?.chartId === chart.id && last.hand === hand) continue
      if (!foldsAllowed && actionFor(chart, hand) === 'fold') continue
      bands.get(bandOf(borderlineDistance(chart, hand)))?.push(hand)
    }
    const hand = rng.pick(pickBand(rng, mix.distanceMix, bands))
    const spot = createSpot(set, rng, { chartId: chart.id, lineup, hand })
    if (spot.correct === 'fold') folds++
    spots.push(spot)
  }
  return spots
}
