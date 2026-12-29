import { NEW_RATING, rate, type Rating } from '../engine/elo'
import { EMPTY_MEMORY, remember, rememberFlop, type Memory } from '../engine/memory'
import { solverKey } from '../engine/solver'
import {
  DEFAULT_SETTINGS, MAX_BATCH, type DecisionRecord, type Mode, type SessionRecord, type Settings, type State, type SyncRequest, type SyncResponse,
} from '../sync'

const QUEUE = { session: 'preflop.queue.session.', decision: 'preflop.queue.decision.' }
const REJECTED = 'preflop.rejected.'
/** The last ratings, memory and settings the server sent. */
const KNOWN = 'preflop.known'

/** Waits this long after an answer, so quick answers travel together. */
const BATCH_MS = 3_000
const RETRY_MS = { first: 2_000, max: 60_000 }

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>

/** Thrown by `send` when the passcode cookie is missing or out of date. */
export class LockedError extends Error {}

export interface Snapshot {
  /** The defaults until this device has heard from the server. */
  settings: Settings
  /** Undefined until this device has heard from the server once. */
  ratings: Record<Mode, Rating> | undefined
  /** What past single-spot answers say about where to train next. Also undefined until then. */
  memory: Memory | undefined
  flopMemory: Memory | undefined
  /** Answers that are only on this device. */
  waiting: number
  /** True when the last try to save failed, so `waiting` is worth mentioning. */
  stuck: boolean
  locked: boolean
}

interface Entry<T> {
  key: string
  raw: string
  value: T
}

/**
 * Keeps every answer in browser storage until the server confirms it, and works out the rating meanwhile.
 * Each item has its own key, so two open tabs cannot overwrite each other's answers.
 */
export class Progress {
  /** Used when browser storage is full or blocked, so answers at least survive until the tab closes. */
  private readonly spare = new Map<string, string>()
  private readonly listeners = new Set<() => void>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private sending = false
  private failures = 0
  private locked = false
  private current: Snapshot

  constructor(
    private readonly storage: StorageLike,
    private readonly send: (batch: SyncRequest) => Promise<SyncResponse>,
  ) {
    this.current = this.read()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  snapshot = (): Snapshot => this.current

  saveSession(session: SessionRecord): void {
    this.put(QUEUE.session + session.id, JSON.stringify(session))
    this.changed()
    this.schedule(BATCH_MS)
  }

  saveDecision(decision: DecisionRecord): void {
    this.put(QUEUE.decision + decision.id, JSON.stringify(decision))
    this.changed()
    this.schedule(BATCH_MS)
  }

  /** Takes over what the server says after a change made outside a save. */
  adopt({ ratings, memory, flopMemory, settings }: State): void {
    this.put(KNOWN, JSON.stringify({ ratings, memory, flopMemory, settings }))
    this.changed()
  }

  /** Sends everything waiting, and fetches the ratings even when nothing is. */
  async flush(): Promise<void> {
    if (this.sending) return
    this.sending = true
    clearTimeout(this.timer)
    this.timer = undefined
    let more = true
    try {
      while (more) {
        const sessions = this.queued<SessionRecord>(QUEUE.session).slice(0, MAX_BATCH)
        const decisions = this.decisions().slice(0, MAX_BATCH)
        const reply = await this.send({ sessions: sessions.map((e) => e.value), decisions: decisions.map((e) => e.value) })
        const current = this.settle([...sessions, ...decisions], reply)
        this.failures = 0
        this.locked = false
        const left = this.queued(QUEUE.session).length + this.decisions().length
        // Stop if the server confirmed nothing, instead of asking again in a tight loop.
        const stalled = left > 0 && reply.saved.length + reply.rejected.length === 0
        more = !current || (left > 0 && !stalled)
        if (stalled) this.failures = 1
        this.changed()
      }
    } catch (error) {
      this.failures++
      this.locked = error instanceof LockedError
    } finally {
      this.sending = false
      this.changed()
    }
    if (this.failures > 0 && !this.locked) {
      this.schedule(Math.min(RETRY_MS.first * 2 ** (this.failures - 1), RETRY_MS.max))
    }
  }

  private schedule(ms: number): void {
    // While tries are failing, keep to the slower rhythm.
    if (this.timer !== undefined || this.sending || this.locked) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush()
    }, ms)
  }

  /** Returns false when settings changed while the reply was on its way, so what it says is out of date. */
  private settle(sent: Entry<SessionRecord | DecisionRecord>[], reply: SyncResponse): boolean {
    const saved = new Set(reply.saved)
    const rejected = new Set(reply.rejected)
    for (const { key, raw, value } of sent) {
      // Unchanged since it was sent? A session may have ended while its start was on the way.
      if (this.get(key) !== raw) continue
      if (rejected.has(value.id)) this.put(REJECTED + value.id, raw)
      if (saved.has(value.id) || rejected.has(value.id)) this.remove(key)
    }
    if (reply.settings.updatedAt < this.current.settings.updatedAt) return false
    this.put(KNOWN, JSON.stringify({ ratings: reply.ratings, memory: reply.memory, flopMemory: reply.flopMemory, settings: reply.settings }))
    return true
  }

  private decisions(): Entry<DecisionRecord>[] {
    return this.queued<DecisionRecord>(QUEUE.decision).sort((a, b) =>
      a.value.createdAt === b.value.createdAt
        ? a.value.id.localeCompare(b.value.id)
        : a.value.createdAt < b.value.createdAt ? -1 : 1,
    )
  }

  private queued<T>(prefix: string): Entry<T>[] {
    const keys = new Set([...this.spare.keys()].filter((k) => k.startsWith(prefix)))
    try {
      for (let i = 0; i < this.storage.length; i++) {
        const key = this.storage.key(i)
        if (key?.startsWith(prefix)) keys.add(key)
      }
    } catch { /* storage is blocked, so only the spare copy exists */ }
    const entries: Entry<T>[] = []
    for (const key of keys) {
      const raw = this.get(key)
      if (raw === null) continue
      try {
        entries.push({ key, raw, value: JSON.parse(raw) as T })
      } catch { /* not ours, or damaged. Leave it alone. */ }
    }
    return entries
  }

  private read(): Snapshot {
    const waiting = this.decisions().map((e) => e.value)
    let ratings: Snapshot['ratings']
    let memory: Snapshot['memory']
    let flopMemory: Snapshot['flopMemory']
    let settings = DEFAULT_SETTINGS
    try {
      const known = JSON.parse(this.get(KNOWN) ?? 'null') as (Omit<State, 'settings' | 'flopMemory'> & Partial<State>) | null
      if (known) {
        const rated = (mode: Mode) => waiting.filter((d) => d.mode === mode).reduce(rate, known.ratings[mode] ?? NEW_RATING)
        ratings = { spots: rated('spots'), hands: rated('hands'), flops: rated('flops') }
        settings = known.settings ?? DEFAULT_SETTINGS
        const { chartMode, activeSetId } = settings
        const inUse = (d: DecisionRecord) =>
          chartMode === 'solver' && activeSetId ? d.chartSet === solverKey(activeSetId) : !d.chartSet.startsWith('solver:')
        memory = waiting.filter((d) => d.mode === 'spots' && inUse(d)).reduce(remember, known.memory)
        // Missing in a copy kept from before flops existed.
        flopMemory = waiting.filter((d) => d.mode === 'flops').reduce(rememberFlop, known.flopMemory ?? EMPTY_MEMORY)
      }
    } catch { /* treat a damaged copy as unknown */ }
    return { settings, ratings, memory, flopMemory, waiting: waiting.length, stuck: this.failures > 0, locked: this.locked }
  }

  private changed(): void {
    this.current = this.read()
    for (const listener of this.listeners) listener()
  }

  private get(key: string): string | null {
    const spare = this.spare.get(key)
    if (spare !== undefined) return spare
    try {
      return this.storage.getItem(key)
    } catch {
      return null
    }
  }

  private put(key: string, value: string): void {
    try {
      this.storage.setItem(key, value)
      this.spare.delete(key)
    } catch {
      this.spare.set(key, value)
    }
  }

  private remove(key: string): void {
    this.spare.delete(key)
    try {
      this.storage.removeItem(key)
    } catch { /* nothing to remove */ }
  }
}
