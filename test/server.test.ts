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
import { exportJson } from '../src/server/export'
import { addChartSet, changeSettings, deleteChartSet, listChartSets, readChartSet } from '../src/server/settings'
import { readSolverSet } from '../src/server/solver-import'
import { readStats } from '../src/server/stats'
import * as schema from '../src/server/schema'
import type { DecisionRecord } from '../src/sync'
import { DEFAULT_SETTINGS } from '../src/sync'
import { decision, HANDOFF_SET, session, uuid } from './records'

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
    expect((await save([], [])).ratings).toEqual({ spots: NEW_RATING, hands: NEW_RATING, flops: NEW_RATING }))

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

describe('flops', () => {
  const bet = { mode: 'flops', chartId: 'facing_bet:Ks7h2d', handClass: '5c5d', heroPosition: 'BB', villainPosition: 'BTN' } as const
  const often = { mode: 'flops', chartId: 'how_often:Th9h8s', handClass: 'any', chosenAction: 'most', correctAction: 'under_half' } as const

  it('have a rating, a memory and stats of their own', async () => {
    const reply = await save([
      decision(1), decision(2, { ...bet, credit: 0, chosenAction: 'fold', correctAction: 'call' }), decision(3, { ...bet, credit: 1 }),
      decision(4, { ...bet, handClass: 'KcQd', credit: 0.5 }), decision(5, { ...often, credit: 0 }),
    ], [session(), session(2, { mode: 'flops' })])
    expect(reply.rejected).toEqual([])
    expect([reply.ratings.spots.count, reply.ratings.hands.count, reply.ratings.flops.count]).toEqual([1, 0, 4])
    expect(Object.keys(reply.memory.skills)).toEqual(['rfi_BTN|other'])
    expect(reply.flopMemory).toEqual({
      skills: { 'facing_bet|pair': [0, 1], 'facing_bet|top': [0.5], 'how_often|any': [0] },
      misses: { 'facing_bet:Ks7h2d|5c5d': 1, 'how_often:Th9h8s|any': 0 },
    })

    const stats = await readStats(db, 'flops')
    expect(stats.answers).toBe(4)
    expect(stats.byNode).toEqual([
      { node: 'facing_bet', right: 2, total: 3 }, { node: 'facing_raise', right: 0, total: 0 }, { node: 'how_often', right: 0, total: 1 },
    ])
    expect(stats.byPosition).toEqual([])
    expect(stats.byType.filter((t) => t.total > 0)).toEqual([{ type: 'top', right: 1, total: 1 }, { type: 'pair', right: 1, total: 2 }])
    expect(stats.mostMissed.map((m) => m.chartId)).toEqual(['how_often:Th9h8s', 'facing_bet:Ks7h2d'])
    expect((await readStats(db, 'spots')).byType).toEqual([])
  })

  it('refuse a question that could not have been asked', async () => {
    const bad = [
      decision(1, { ...bet, chartId: 'facing_bet:junk' }), decision(2, { ...bet, handClass: 'A9o' }), decision(3, { ...often, handClass: '5c5d' }),
      decision(4, { handClass: '5c5d' }), decision(5, { ...bet, chartId: 'rfi_BTN' }),
    ]
    expect((await save([...bad, decision(6, bet)])).rejected).toEqual(bad.map((d) => d.id))
  })
})

describe('settings', () => {
  it('start at the defaults and change one at a time', async () => {
    expect((await save([], [])).settings).toEqual(DEFAULT_SETTINGS)
    await changeSettings(db, { sessionLength: 30 })
    const state = await changeSettings(db, { reviewedCharts: 'draft-1' })
    expect(state!.settings).toMatchObject({ sessionLength: 30, reviewedCharts: 'draft-1', chartMode: 'simplified' })
    expect(state!.settings.updatedAt > DEFAULT_SETTINGS.updatedAt).toBe(true)
  })

  it('work both ratings out again from a new start', async () => {
    await save(range(1, 40))
    const state = await changeSettings(db, { startElo: 1500 })
    const want = range(1, 40).reduce(rate, { elo: 1500, count: 0 })
    expect(state!.ratings.spots.elo).toBeCloseTo(want.elo, 9)
    expect(state!.ratings.hands).toEqual({ elo: 1500, count: 0 })
    // Later answers carry on from there.
    expect((await save([decision(41)])).ratings.spots.elo).toBeCloseTo(rate(want, decision(41)).elo, 9)
  })

  it('refuse solver mode without a set', async () => {
    expect(await changeSettings(db, { chartMode: 'solver' })).toBeUndefined()
    expect(await changeSettings(db, { activeSetId: uuid(5) })).toBeUndefined()
  })
})

describe('solver sets', () => {
  it('are stored, chosen, used and deleted', async () => {
    const { settings } = await addChartSet(db, HANDOFF_SET)
    const id = settings.activeSetId!
    expect(settings.chartMode).toBe('simplified')
    expect(await listChartSets(db)).toMatchObject([{ id, name: 'My 100bb set', spots: 1 }])
    expect(await readChartSet(db, id)).toEqual(HANDOFF_SET)

    expect((await changeSettings(db, { chartMode: 'solver' }))!.settings.chartMode).toBe('solver')
    // A second import does not take over from the set in use.
    expect((await addChartSet(db, { ...HANDOFF_SET, name: 'Other' })).settings.activeSetId).toBe(id)

    expect((await deleteChartSet(db, id)).settings).toMatchObject({ chartMode: 'simplified', activeSetId: null })
    expect(await listChartSets(db)).toHaveLength(1)
  })

  it('keep their own memory and stats, but share the rating', async () => {
    const id = (await addChartSet(db, HANDOFF_SET)).settings.activeSetId!
    await save([decision(3), decision(6, { chartSet: `solver:${id}`, handClass: 'K7o' })])
    const simplified = await save([], [])
    expect(Object.keys(simplified.memory.misses)).toEqual(['rfi_BTN|K9o'])
    expect((await readStats(db, 'spots')).answers).toBe(1)

    const solver = (await changeSettings(db, { chartMode: 'solver' }))!
    expect(Object.keys(solver.memory.misses)).toEqual(['rfi_BTN|K7o'])
    expect(solver.ratings).toEqual(simplified.ratings)
    const stats = await readStats(db, 'spots')
    expect(stats.byNode.find((n) => n.node === 'unopened')).toMatchObject({ right: 0, total: 1 })
  })
})

describe('import', () => {
  const read = (change: (set: any) => void) => {
    const set = structuredClone(HANDOFF_SET)
    change(set)
    const result = readSolverSet(JSON.stringify(set))
    return 'problems' in result ? result.problems : []
  }
  it('accepts the example from the handoff', () => expect(read(() => {})).toEqual([]))

  it.each<[string, (set: any) => void, object]>([
    ['frequencies that do not add up', (s) => (s.spots[0].hands.K7o = { raise: 0.4, fold: 0.5 }), { spot: 'rfi_BTN', hand: 'K7o', message: 'frequencies add up to 0.9 instead of 1' }],
    ['a hand that does not exist', (s) => (s.spots[0].hands['9Ko'] = { raise: 1 }), { spot: 'rfi_BTN', hand: '9Ko' }],
    ['an unknown action', (s) => (s.spots[0].hands.K7o = { shove: 1 }), { spot: 'rfi_BTN', hand: 'K7o' }],
    ['a frequency above 1', (s) => (s.spots[0].hands.K7o = { raise: 40, fold: 60 }), { spot: 'rfi_BTN', hand: 'K7o' }],
    ['an unknown node', (s) => (s.spots[0].node = 'rfi'), { spot: 'rfi_BTN' }],
    ['an unknown position', (s) => (s.spots[0].hero = ['MP']), { spot: 'rfi_BTN' }],
    ['another stack depth', (s) => (s.stackBb = 40), { message: 'stackBb is 40, but this app only plays 100bb deep' }],
    ['a raise that is too small', (s) => (s.spots[0].raiseTo = 1.5), { spot: 'rfi_BTN' }],
    ['raises without a size', (s) => (s.spots[0].raiseTo = null), { spot: 'rfi_BTN', hand: 'K9o', message: 'raises, but the spot has no raiseTo' }],
    ['a check facing a bet', (s) => (s.spots[0].hands.K7o = { check: 1 }), { spot: 'rfi_BTN', hand: 'K7o' }],
    ['a repeated spot', (s) => s.spots.push(structuredClone(s.spots[0])), { spot: 'rfi_BTN', message: 'is used by two spots' }],
    ['two spots for the same seats', (s) => s.spots.push({ ...structuredClone(s.spots[0]), id: 'again' }), { spot: 'again', message: 'covers the same seats as rfi_BTN' }],
    ['seats that cannot meet', (s) => Object.assign(s.spots[0], { node: 'facing_open', hero: ['UTG'], villain: ['BB'] }), { spot: 'rfi_BTN' }],
  ])('names the place of %s', (_, change, want) => {
    const problems = read(change)
    expect(problems[0]).toMatchObject(want)
  })

  it('reports every bad hand, not only the first', () =>
    expect(read((s) => Object.assign(s.spots[0].hands, { K8o: { raise: 0.5 }, K6o: { raise: 0.5 } }))).toHaveLength(2))
  it('copes with files that are not sets', () => {
    for (const text of ['', 'hello', '[]', '{}', 'null', '{"spots":5}']) expect('problems' in readSolverSet(text), text).toBe(true)
  })
})

describe('export', () => {
  it('holds everything as one JSON file, whatever its length', async () => {
    const many = Array.from({ length: 2500 }, (_, i) => decision(i + 1))
    for (let i = 0; i < many.length; i += 100) await save(many.slice(i, i + 100))
    await addChartSet(db, HANDOFF_SET)
    await tryLogin(db, 'a', () => false)
    let text = ''
    for await (const piece of exportJson(db)) text += piece
    const data = JSON.parse(text)
    expect(data.decisions.map((d: { id: string }) => d.id)).toEqual(many.map((d) => d.id))
    expect(data).toMatchObject({ sessions: [{ id: uuid(901) }], chartSets: [{ name: 'My 100bb set' }], settings: { sessionLength: 20 } })
    expect(text).not.toContain('login')
  }, 30_000)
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
