import { DRILL, ELO } from './config'
import type { Node } from './engine/charts'
import type { FlopNode, HandType } from './engine/flop'
import type { Rating } from './engine/elo'
import type { Memory } from './engine/memory'
import type { Position } from './engine/positions'
import type { DecisionRecord, SessionRecord } from './sync-schema'

export type { DecisionRecord, SessionRecord }

/** What the phone sends to the server. The server works out the rating itself. */
export const MODES = ['spots', 'hands', 'flops'] as const
export type Mode = (typeof MODES)[number]

export const MAX_BATCH = 100

export interface SyncRequest {
  sessions: SessionRecord[]
  decisions: DecisionRecord[]
}

export const CHART_MODES = ['simplified', 'solver'] as const
export type ChartMode = (typeof CHART_MODES)[number]

export interface Settings {
  chartMode: ChartMode
  /** The solver set in use, or last used. */
  activeSetId: string | null
  sessionLength: number
  startElo: number
  /** The version of the simplified charts the owner has marked as reviewed. */
  reviewedCharts: string | null
  updatedAt: string
}

export const DEFAULT_SETTINGS: Settings = {
  chartMode: 'simplified',
  activeSetId: null,
  sessionLength: DRILL.sessionLength,
  startElo: ELO.start,
  reviewedCharts: null,
  updatedAt: new Date(0).toISOString(),
}

export type SettingsPatch = Partial<Pick<Settings, 'chartMode' | 'sessionLength' | 'startElo' | 'reviewedCharts'> & { activeSetId: string }>

export interface ChartSetInfo {
  id: string
  name: string
  spots: number
  createdAt: string
}

/** Everything the app needs to train, which each device keeps a copy of. */
export interface State {
  ratings: Record<Mode, Rating>
  /** Built from single-spot answers graded by the charts in use now. */
  memory: Memory
  /** The same for flops. */
  flopMemory: Memory
  settings: Settings
}

export interface SyncResponse extends State {
  /** Sessions and decisions that are now in the database. */
  saved: string[]
  /** Items that can never be saved. The phone sets them aside and stops sending them. */
  rejected: string[]
}

export interface Tally {
  right: number
  total: number
}

export interface Stats {
  /** Where the rating stood at the end of each recent session, oldest first. */
  ratings: { at: string; elo: number }[]
  /** The ones below cover this many recent answers. */
  answers: number
  byNode: (Tally & { node: Node | FlopNode })[]
  /** Empty for flops, which are always the button against the big blind. */
  byPosition: (Tally & { position: Position })[]
  /** Only for flops. */
  byType: (Tally & { type: HandType })[]
  mostMissed: (Tally & { chartId: string; handClass: string })[]
}
