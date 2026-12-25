import { PGlite } from '@electric-sql/pglite'
import { asc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { beforeEach, describe, expect, it } from 'vitest'
import { NEW_RATING, rate } from '../src/engine/elo'
import type { Db } from '../src/server/db'
import { LOGIN_LIMIT, tryLogin } from '../src/server/login-limit'
import { saveProgress } from '../src/server/progress'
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
