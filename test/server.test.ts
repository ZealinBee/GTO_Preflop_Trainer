import { PGlite } from '@electric-sql/pglite'
import { asc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { beforeEach, describe, expect, it } from 'vitest'
import { NEW_RATING, rate } from '../src/engine/elo'
import { EMPTY_MEMORY, remember } from '../src/engine/memory'
import type { Db } from '../src/server/db'
import { LOGIN_LIMIT, tryLogin } from '../src/server/login-limit'
import { saveProgress } from '../src/server/progress'
import { readStats } from '../src/server/stats'
import * as schema from '../src/server/schema'
import type { DecisionRecord } from '../src/sync'
import { decision, session, uuid } from './records'

/** The committed migrations, on a real Postgres running in memory. */
let db: Db
const client = new PGlite()
beforeEach(async () => {
  await client.exec('drop schema public cascade; create schema public; drop schema if exists drizzle cascade;')
  const local = drizzle({ client, schema })
  await migrate(local, { migrationsFolder: 'drizzle' })
  db = local
})

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => decision(from + i))
const rated = (all: DecisionRecord[]) => all.reduce(rate, NEW_RATING)
const save = (decisions: unknown[], sessions: unknown[] = [session()]) => saveProgress(db, { sessions, decisions })
const rows = () => db.select().from(schema.decisions).orderBy(asc(schema.decisions.createdAt))

describe('saveProgress', () => {
  it('returns a new rating for an empty database', async () =>
    expect((await save([], [])).ratings).toEqual({ spots: NEW_RATING, hands: NEW_RATING }))

  it('stores answers with the rating before and after each one', async () => {
    const reply = await save(range(1, 5))
    expect(reply.saved).toHaveLength(6)
    expect(reply.ratings.spots).toEqual(rated(range(1, 5)))
    const stored = await rows()
    expect(stored[0]).toMatchObject({ eloBefore: 1000, handClass: 'K9o', credit: 1 })
    stored.slice(1).forEach((row, i) => expect(row.eloBefore).toBe(stored[i]!.eloAfter))
  })

  it('does nothing the second time the same batch arrives', async () => {
    const first = await save(range(1, 5))
    const again = await save(range(1, 5))
    expect(again).toEqual(first)
    expect(await rows()).toHaveLength(5)
  })

  it('works the rating out in the order answers were given, not the order they arrived', async () => {
    await save(range(21, 40))
    await save(range(1, 10))
    const { ratings } = await save(range(11, 20))
    expect(ratings.spots.count).toBe(40)
    expect(ratings.spots.elo).toBeCloseTo(rated(range(1, 40)).elo, 9)
    expect((await rows()).at(-1)!.eloAfter).toBeCloseTo(ratings.spots.elo, 9)
  })

  it('gives the same rating when batches arrive at once', async () => {
    await Promise.all([save(range(1, 10)), save(range(11, 20)), save(range(21, 30))])
    expect((await save([], [])).ratings.spots.elo).toBeCloseTo(rated(range(1, 30)).elo, 9)
  })

  it('keeps one rating per mode, and leaves replays out of it', async () => {
    const { ratings } = await save([decision(1), decision(2, { mode: 'hands' }), decision(3, { isReplay: true }), decision(4)])
    expect(ratings.spots).toEqual(rated([decision(1), decision(4)]))
    expect(ratings.hands).toEqual(rated([decision(2)]))
    const replay = (await rows()).find((r) => r.isReplay)!
    expect(replay.eloAfter).toBe(replay.eloBefore)
  })

  it('sets a bad item aside and saves the rest', async () => {
    const bad = { ...decision(2), chosenAction: 'shove' }
    const reply = await save([decision(1), bad, decision(3), 'junk'])
    expect(reply.rejected).toEqual([uuid(2)])
    expect(reply.saved).toContain(uuid(1))
    expect(await rows()).toHaveLength(2)
  })

  it('saves answers even when their session never arrived', async () => {
    await save([decision(1)], [])
    expect(await rows()).toHaveLength(1)
  })

  it('never clears the end of a session', async () => {
    const endedAt = '2026-01-01T01:00:00.000Z'
    await save([], [session(1, { endedAt })])
    await save([], [session(1)])
    expect((await db.select().from(schema.sessions))[0]!.endedAt?.toISOString()).toBe(endedAt)
  })
})

describe('memory', () => {
  it('matches a replay of the whole history, even when it is long', async () => {
    const hands = ['K9o', 'A2o', 'T8o', '99', 'K8o', '87s']
    // A pattern that leaves some hands cleared, some halfway and some just missed.
    const history = Array.from({ length: 400 }, (_, i) => decision(i + 1, { handClass: hands[(i * 7) % 6]!, credit: (i * 13) % 5 > 1 ? 1 : 0 }))
    for (let i = 0; i < 400; i += 100) await save(history.slice(i, i + 100))
    const { memory } = await save([], [])
    expect(memory).toEqual(history.reduce(remember, EMPTY_MEMORY))
    expect(Object.keys(memory.misses).length).toBeGreaterThan(0)
  })
  it('leaves out replays and full hands', async () =>
    expect((await save([decision(3, { isReplay: true }), decision(6, { mode: 'hands' })])).memory).toEqual(EMPTY_MEMORY))
})

describe('readStats', () => {
  it('is empty at first', async () =>
    expect(await readStats(db, 'spots')).toMatchObject({ ratings: [], answers: 0, mostMissed: [] }))

  it('adds up answers by scenario, position and hand', async () => {
    const bb = { chartId: 'BB_vs_UTG_open', heroPosition: 'BB', handClass: 'A9o' } as const
    await save([
      ...range(1, 6), // two misses of K9o on the button
      decision(7, { ...bb, credit: 0 }), decision(8, { ...bb, credit: 0 }), decision(9, { ...bb, credit: 0 }),
      decision(10, { ...bb, handClass: 'JJ', credit: 1 }),
      decision(11, { ...bb, credit: 0, isReplay: true }),
    ])
    const stats = await readStats(db, 'spots')
    expect(stats.answers).toBe(10)
    expect(stats.byNode.find((n) => n.node === 'unopened')).toMatchObject({ right: 4, total: 6 })
    expect(stats.byNode.find((n) => n.node === 'facing_open')).toMatchObject({ right: 1, total: 4 })
    expect(stats.byPosition.find((p) => p.position === 'BB')).toMatchObject({ right: 1, total: 4 })
    expect(stats.mostMissed).toEqual([
      { chartId: 'BB_vs_UTG_open', handClass: 'A9o', right: 0, total: 3 },
      { chartId: 'rfi_BTN', handClass: 'K9o', right: 4, total: 6 },
    ])
  })

  it('gives the rating at the end of each session, oldest first', async () => {
    await save(range(1, 10).map((d, i) => ({ ...d, sessionId: uuid(i < 4 ? 901 : 902) })), [session(1), session(2)])
    const all = await rows()
    expect((await readStats(db, 'spots')).ratings).toEqual([all[3]!, all[9]!].map((r) => ({ at: r.createdAt.toISOString(), elo: r.eloAfter })))
  })
})

describe('tryLogin', () => {
  const start = new Date('2026-01-01T00:00:00Z')
  const wrong = (source = 'a', now = start) => tryLogin(db, source, () => false, now)
  const right = (source = 'a', now = start) => tryLogin(db, source, () => true, now)

  it('blocks an address after five wrong tries, even with the right passcode', async () => {
    for (let i = 0; i < LOGIN_LIMIT.perSource; i++) expect(await wrong()).toEqual({ ok: false })
    expect(await right()).toEqual({ ok: false, retryInMs: LOGIN_LIMIT.windowMs })
    expect(await right('b')).toEqual({ ok: true })
    expect(await right('a', new Date(start.getTime() + LOGIN_LIMIT.windowMs + 1))).toEqual({ ok: true })
  })

  it('counts tries made at the same moment', async () => {
    let checked = 0
    await Promise.all(Array.from({ length: 30 }, () => tryLogin(db, 'a', () => (checked++, false), start)))
    expect(checked).toBe(LOGIN_LIMIT.perSource)
  })

  it('has a limit across all addresses', async () => {
    for (let i = 0; i < LOGIN_LIMIT.overall; i++) await wrong(`source ${i}`)
    expect(await right('new')).toMatchObject({ ok: false })
  })

  it('starts counting again after a right passcode', async () => {
    for (let i = 0; i < 4; i++) await wrong()
    await right()
    for (let i = 0; i < 4; i++) await wrong()
    expect(await right()).toEqual({ ok: true })
  })
})
