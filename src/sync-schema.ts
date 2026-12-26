/** Checks for what arrives at the server. Kept apart from `sync.ts` so the phone does not download the validator. */
import { z } from 'zod'
import { SESSION_LENGTHS, START_ELO } from './config'
import { ACTIONS } from './engine/charts'
import { POSITIONS } from './engine/positions'
import { CHART_MODES, MAX_BATCH, MODES, type SettingsPatch } from './sync'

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

/** Items are checked one by one on the server, so a bad one cannot hold up the rest. */
export const syncSchema = z.object({
  sessions: z.array(z.unknown()).max(MAX_BATCH),
  decisions: z.array(z.unknown()).max(MAX_BATCH),
})

export const settingsPatchSchema = z
  .strictObject({
    chartMode: z.enum(CHART_MODES),
    activeSetId: z.uuid(),
    sessionLength: z.literal(SESSION_LENGTHS),
    startElo: z.int().min(START_ELO.min).max(START_ELO.max),
    reviewedCharts: text.nullable(),
  })
  .partial() satisfies z.ZodType<SettingsPatch>
