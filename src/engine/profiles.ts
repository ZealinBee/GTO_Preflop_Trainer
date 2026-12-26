import type { HandClass } from './cards'
import { PROFILE_IDS, type ProfileId } from './charts'
import { parseRange } from './range'

/** What a non-Regular opponent does. A missing range is empty, so they never take that action. */
const RANGES = [
  'open', 'limp', 'callOpen', 'threeBet', 'limpCallIso', 'callThreeBet', 'fourBet', 'callFourBet', 'jam', 'callJam',
] as const
export type RangeName = (typeof RANGES)[number]

export interface Profile {
  id: ProfileId
  label: string
  /** Relative chance of sitting in any seat. */
  weight: number
  /** Undefined for a Regular, who plays the baseline charts. */
  ranges?: Record<RangeName, ReadonlySet<HandClass>>
}

export type RawProfiles = Record<ProfileId, { seatWeight: number; label: string } & Partial<Record<RangeName | 'behaviour', string>>>

export function compileProfiles(raw: RawProfiles): Record<ProfileId, Profile> {
  const compile = (id: ProfileId): Profile => {
    const { seatWeight, label, ...rest } = raw[id]
    const base = { id, label, weight: seatWeight }
    if (id === 'regular') return base
    const ranges = Object.fromEntries(RANGES.map((name) => [name, parseRange(rest[name] ?? '')])) as unknown
    return { ...base, ranges: ranges as Record<RangeName, ReadonlySet<HandClass>> }
  }
  return Object.fromEntries(PROFILE_IDS.map((id) => [id, compile(id)])) as Record<ProfileId, Profile>
}
