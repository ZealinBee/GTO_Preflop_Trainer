import { z } from 'zod'
import { ACTIONS, type Node } from './engine/charts'
import type { Memory } from './engine/memory'
import { POSITIONS, type Position } from './engine/positions'

/** What the phone sends to the server. The server works out the rating itself. */
export const MODES = ['spots', 'hands'] as const
export type Mode = (typeof MODES)[number]

const text = z.string().min(1).max(64)
const time = z.iso.datetime()

export const sessionSchema = z.object({
  id: z.uuid(),
  mode: z.enum(MODES),
  startedAt: time,
  endedAt: time.nullable(),
})
export type SessionRecord = z.infer<typeof sessionSchema>

export const decisionSchema = z.object({
  /** Made on the phone, so sending the same answer twice is harmless. */
  id: z.uuid(),
  sessionId: z.uuid(),
  handId: z.uuid().nullable(),
  createdAt: time,
  mode: z.enum(MODES),
  chartSet: text,
  chartId: text,
  handClass: z.string().regex(/^[2-9TJQKA]{2}[so]?$/),
  heroPosition: z.enum(POSITIONS),
  villainPosition: z.enum(POSITIONS).nullable(),
  villainProfile: text.nullable(),
  chosenAction: z.enum(ACTIONS),
  correctAction: z.enum(ACTIONS),
  credit: z.number().min(0).max(1),
  distance: z.int().min(1).max(24).nullable(),
  difficulty: z.int().min(0).max(4000),
  responseMs: z.int().min(0),
  isReplay: z.boolean(),
})
export type DecisionRecord = z.infer<typeof decisionSchema>

export const MAX_BATCH = 100

/** Items are checked one by one on the server, so a bad one cannot hold up the rest. */
export const syncSchema = z.object({
  sessions: z.array(z.unknown()).max(MAX_BATCH),
  decisions: z.array(z.unknown()).max(MAX_BATCH),
})

export interface SyncRequest {
  sessions: SessionRecord[]
  decisions: DecisionRecord[]
}

export interface SyncResponse {
  /** Sessions and decisions that are now in the database. */
  saved: string[]
  /** Items that can never be saved. The phone sets them aside and stops sending them. */
  rejected: string[]
  ratings: Record<Mode, { elo: number; count: number }>
  /** Built from single-spot answers. */
  memory: Memory
}

export interface Tally {
  right: number
  total: number
}

export interface Stats {
  /** Where the rating stood at the end of each recent session, oldest first. */
  ratings: { at: string; elo: number }[]
  /** The three below cover this many recent answers. */
  answers: number
  byNode: (Tally & { node: Node })[]
  byPosition: (Tally & { position: Position })[]
  mostMissed: (Tally & { chartId: string; handClass: string })[]
}
