/** Checks for what arrives at the server. Kept apart from `sync.ts` so the phone does not download the validator. */
import { z } from 'zod'
import { SESSION_LENGTHS, START_ELO } from './config'
import { ACTIONS } from './engine/charts'
import { ANY_HAND, FLOP_NODES, HOW_OFTEN } from './engine/flop'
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

/** Two cards, as in "5c5d". */
const COMBO = /^([2-9TJQKA][shdc]){2}$/
const FLOP_CHART = new RegExp(`^(${FLOP_NODES.join('|')}):([2-9TJQKA][shdc]){3}$`)

export const decisionSchema = z.object({
  /** Made on the phone, so sending the same answer twice is harmless. */
  id: z.uuid(),
  sessionId: z.uuid(),
  handId: z.uuid().nullable(),
  createdAt: time,
  mode: z.enum(MODES),
  chartSet: text,
  chartId: text,
  /** A starting hand, exact cards on a flop, or `any`. Checked against the mode below. */
  handClass: z.string().max(4),
  heroPosition: z.enum(POSITIONS),
  villainPosition: z.enum(POSITIONS).nullable(),
  villainProfile: text.nullable(),
  chosenAction: z.enum([...ACTIONS, ...HOW_OFTEN]),
  correctAction: z.enum([...ACTIONS, ...HOW_OFTEN]),
  credit: z.number().min(0).max(1),
  distance: z.int().min(1).max(24).nullable(),
  difficulty: z.int().min(0).max(4000),
  responseMs: z.int().min(0),
  isReplay: z.boolean(),
}).refine(
  // What was asked is read back from these two later, so nonsense must not get in.
  ({ mode, chartId, handClass }) =>
    mode === 'flops'
      ? FLOP_CHART.test(chartId) && (chartId.startsWith('how_often:') ? handClass === ANY_HAND : COMBO.test(handClass))
      : /^[2-9TJQKA]{2}[so]?$/.test(handClass),
  { error: 'The hand does not fit the question', path: ['handClass'] },
)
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
