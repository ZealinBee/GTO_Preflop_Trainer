import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LockedError, Progress, type StorageLike } from '../src/client/progress'
import { NEW_RATING, rate, type Rating } from '../src/engine/elo'
import { EMPTY_MEMORY, remember } from '../src/engine/memory'
import type { DecisionRecord, SyncRequest, SyncResponse } from '../src/sync'
import { at, decision, session } from './records'

class FakeStorage implements StorageLike {
  map = new Map<string, string>()
  full = false
  get length() { return this.map.size }
  key = (i: number) => [...this.map.keys()][i] ?? null
  getItem = (k: string) => this.map.get(k) ?? null
  removeItem = (k: string) => void this.map.delete(k)
  setItem = (k: string, v: string) => {
    if (this.full) throw new Error('QuotaExceededError')
    this.map.set(k, v)
  }
}

/** Stores what it is sent, once per id, like the real server. */
class FakeServer {
  stored = new Map<string, DecisionRecord>()
  online = true
  loseReply = false
  calls = 0
  send = async ({ sessions, decisions }: SyncRequest): Promise<SyncResponse> => {
    this.calls++
    if (!this.online) throw new Error('offline')
    for (const d of decisions) this.stored.set(d.id, d)
    if (this.loseReply) throw new Error('the reply was lost')
    return { saved: [...sessions, ...decisions].map((x) => x.id), rejected: [], ratings: { spots: this.rating(), hands: NEW_RATING }, memory: this.memory() }
  }
  memory = () => [...this.stored.values()].reduce(remember, EMPTY_MEMORY)
  rating = (): Rating => [...this.stored.values()].reduce(rate, NEW_RATING)
}

let storage: FakeStorage
let server: FakeServer
beforeEach(() => {
  vi.useFakeTimers()
  storage = new FakeStorage()
  server = new FakeServer()
})
afterEach(() => void vi.useRealTimers())

describe('Progress', () => {
  it('sends quick answers together', async () => {
    const p = new Progress(storage, server.send)
    for (let i = 1; i <= 4; i++) p.saveDecision(decision(i))
    expect(p.snapshot().waiting).toBe(4)
    await vi.advanceTimersByTimeAsync(5_000)
    expect(server.calls).toBe(1)
    expect(p.snapshot()).toMatchObject({ waiting: 0, stuck: false, ratings: { spots: server.rating() } })
  })

  it('keeps answers through an outage and a restart, then sends them by itself', async () => {
    const first = new Progress(storage, server.send)
    await first.flush()
    server.online = false
    first.saveSession(session())
    for (let i = 1; i <= 7; i++) first.saveDecision(decision(i))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(first.snapshot()).toMatchObject({ waiting: 7, stuck: true })
    vi.clearAllTimers()

    const second = new Progress(storage, server.send)
    expect(second.snapshot().waiting).toBe(7)
    // The rating is right before the server has heard of these answers.
    expect(second.snapshot().ratings?.spots).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => decision(n)).reduce(rate, NEW_RATING))
    expect(second.snapshot().memory).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => decision(n)).reduce(remember, EMPTY_MEMORY))
    await second.flush()
    server.online = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect(server.stored.size).toBe(7)
    expect(second.snapshot()).toMatchObject({ waiting: 0, stuck: false })
  })

  it('is not confused by a reply that got lost', async () => {
    const p = new Progress(storage, server.send)
    p.saveDecision(decision(1))
    server.loseReply = true
    await p.flush()
    expect(p.snapshot().waiting).toBe(1)
    server.loseReply = false
    await p.flush()
    expect(server.stored.size).toBe(1)
    expect(p.snapshot()).toMatchObject({ waiting: 0, ratings: { spots: { count: 1 } } })
  })

  it('keeps what changed while a save was on its way', async () => {
    let release = () => {}
    const p = new Progress(storage, async (batch) => {
      await new Promise<void>((resolve) => (release = resolve))
      return server.send(batch)
    })
    p.saveSession(session())
    p.saveDecision(decision(1))
    const flushing = p.flush()
    p.saveSession(session(1, { endedAt: at(60) }))
    p.saveDecision(decision(2))
    release()
    await vi.advanceTimersByTimeAsync(0)
    expect(p.snapshot().waiting).toBe(1)
    expect([...storage.map.values()].some((v) => v.includes(at(60)))).toBe(true)
    release()
    await flushing
    expect(p.snapshot().waiting).toBe(0)
  })

  it('sends a long backlog in several batches, oldest first', async () => {
    const p = new Progress(storage, server.send)
    for (let i = 250; i >= 1; i--) p.saveDecision(decision(i))
    await p.flush()
    expect(server.calls).toBe(3)
    expect([...server.stored.keys()]).toEqual([...server.stored.keys()].sort())
    expect(p.snapshot().waiting).toBe(0)
  })

  it('sets rejected answers aside without losing them', async () => {
    const p = new Progress(storage, async ({ decisions }) => ({
      saved: [], rejected: decisions.map((d) => d.id), ratings: { spots: NEW_RATING, hands: NEW_RATING }, memory: EMPTY_MEMORY,
    }))
    p.saveDecision(decision(1))
    await p.flush()
    expect(p.snapshot().waiting).toBe(0)
    expect([...storage.map.keys()].some((k) => k.startsWith('preflop.rejected.'))).toBe(true)
  })

  it('stops trying when the passcode is needed, and keeps the answers', async () => {
    let calls = 0
    const p = new Progress(storage, async () => { calls++; throw new LockedError() })
    p.saveDecision(decision(1))
    await vi.advanceTimersByTimeAsync(300_000)
    expect(calls).toBe(1)
    expect(p.snapshot()).toMatchObject({ locked: true, waiting: 1 })
  })

  it('still works when storage is full', async () => {
    storage.full = true
    const p = new Progress(storage, server.send)
    p.saveDecision(decision(1))
    expect(p.snapshot().waiting).toBe(1)
    await p.flush()
    expect(server.stored.size).toBe(1)
    expect(p.snapshot().waiting).toBe(0)
  })
})
