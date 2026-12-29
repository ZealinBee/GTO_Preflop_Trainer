import { DRILL } from '@/config'
import { MODES, type Mode } from '@/sync'
import { lastMode, progress } from './useProgress'

/** `?seed=` makes a session repeatable, for tests. It also leaves history out of the choice of questions. */
const query = (name: string) => new URLSearchParams(window.location.search).get(name)
export const fixedSeed = () => query('seed')

/** `?mode=` wins over the mode used last. */
export const startingMode = (): Mode => MODES.find((m) => m === query('mode')) ?? lastMode()

export function newSeed(): number {
  const seed = fixedSeed()
  return seed ? Number(seed) : (crypto.getRandomValues(new Uint32Array(1))[0] as number)
}

export const sessionLength = () => (fixedSeed() ? DRILL.sessionLength : progress().snapshot().settings.sessionLength)
