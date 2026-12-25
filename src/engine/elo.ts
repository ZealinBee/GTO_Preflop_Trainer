import { ELO } from '../config'
import type { Node } from './charts'

export interface Rating {
  elo: number
  /** Rated decisions so far. Replays do not count. */
  count: number
}

export const NEW_RATING: Rating = { elo: ELO.start, count: 0 }

/** `distance` is null when no comparable hand plays differently. */
export function difficultyOf(node: Node, distance: number | null): number {
  const base = distance === null ? ELO.far : (ELO.byDistance[distance - 1] ?? ELO.far)
  return base + ELO.byNode[node]
}

export interface RatedAnswer {
  difficulty: number
  /** 0 to 1. */
  credit: number
  isReplay: boolean
}

/** Replays leave the rating alone. */
export function rate({ elo, count }: Rating, { difficulty, credit, isReplay }: RatedAnswer): Rating {
  if (isReplay) return { elo, count }
  const expected = 1 / (1 + 10 ** ((difficulty - elo) / 400))
  const k = count < ELO.newDecisions ? ELO.kNew : ELO.k
  return { elo: elo + k * (credit - expected), count: count + 1 }
}
