import { and, asc, count, desc, eq, gte, inArray, lt, lte, notLike, sql } from 'drizzle-orm'
import { rate, type Rating } from '../engine/elo'
import { EMPTY_MEMORY, RECENT, remember, rememberFlop, type Memory } from '../engine/memory'
import { solverKey } from '../engine/solver'
import { MODES, type DecisionRecord, type Mode, type SessionRecord, type Settings, type State, type SyncResponse } from '../sync'
import { decisionSchema, sessionSchema } from '../sync-schema'
import type { Db } from './db'
import { decisions, sessions } from './schema'
import { readSettings } from './settings-row'

/** Any fixed number. Makes saves queue up, so two at once cannot work out the rating from the same start. */
const SAVE_LOCK = 71001
export const lockSaves = (tx: Db) => tx.execute(sql`select pg_advisory_xact_lock(${SAVE_LOCK})`)

/** Keeps answers graded by one solver set, or by the simplified charts, apart from the rest. */
export const gradedBy = ({ chartMode, activeSetId }: Settings) =>
  chartMode === 'solver' && activeSetId ? eq(decisions.chartSet, solverKey(activeSetId)) : notLike(decisions.chartSet, 'solver:%')

const idOf = (item: unknown): string | undefined => {
  const id = (item as { id?: unknown } | null)?.id
  return typeof id === 'string' ? id : undefined
}

async function ratingBefore(db: Db, mode: Mode, startElo: number, before?: Date): Promise<Rating> {
  const earlier = before ? and(eq(decisions.mode, mode), lt(decisions.createdAt, before)) : eq(decisions.mode, mode)
  const [last] = await db
    .select({ elo: decisions.eloAfter })
    .from(decisions)
    .where(earlier)
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(1)
  const [rated] = await db.select({ n: count() }).from(decisions).where(and(earlier, eq(decisions.isReplay, false)))
  return { elo: last?.elo ?? startElo, count: rated?.n ?? 0 }
}

/** Replays the rating from `from` onwards, in the order the answers were given. */
export async function recompute(db: Db, mode: Mode, startElo: number, from: Date): Promise<void> {
  let rating = await ratingBefore(db, mode, startElo, from)
  const rows = await db
    .select()
    .from(decisions)
    .where(and(eq(decisions.mode, mode), gte(decisions.createdAt, from)))
    .orderBy(asc(decisions.createdAt), asc(decisions.id))
  const changes = rows.map((row) => {
    const before = rating.elo
    rating = rate(rating, row)
    return { id: row.id, before, after: rating.elo }
  })
  await db.execute(sql`
    update decisions set elo_before = v.before, elo_after = v.after
    from jsonb_to_recordset(${JSON.stringify(changes)}::jsonb) as v(id uuid, before float8, after float8)
    where decisions.id = v.id`)
}

/** Enough recent answers per question to rebuild the memory exactly, however long the history gets. */
async function memoryOf(db: Db, mode: 'spots' | 'flops', settings: Settings): Promise<Memory> {
  const ranked = db
    .select({
      id: decisions.id,
      createdAt: decisions.createdAt,
      chartId: decisions.chartId,
      handClass: decisions.handClass,
      credit: decisions.credit,
      isReplay: decisions.isReplay,
      age: sql<number>`row_number() over (partition by ${decisions.chartId}, ${decisions.handClass}
        order by ${decisions.createdAt} desc, ${decisions.id} desc)`.as('age'),
    })
    .from(decisions)
    .where(and(eq(decisions.mode, mode), eq(decisions.isReplay, false), mode === 'spots' ? gradedBy(settings) : undefined))
    .as('ranked')
  const rows = await db.select().from(ranked).where(lte(ranked.age, RECENT)).orderBy(asc(ranked.createdAt), asc(ranked.id))
  return rows.reduce(mode === 'spots' ? remember : rememberFlop, EMPTY_MEMORY)
}

export async function readState(db: Db): Promise<State> {
  const settings = await readSettings(db)
  return {
    settings,
    ratings: {
      spots: await ratingBefore(db, 'spots', settings.startElo),
      hands: await ratingBefore(db, 'hands', settings.startElo),
      flops: await ratingBefore(db, 'flops', settings.startElo),
    },
    memory: await memoryOf(db, 'spots', settings),
    flopMemory: await memoryOf(db, 'flops', settings),
  }
}

/** Saves a batch from the phone and returns what is stored. Safe to repeat with the same items. */
export async function saveProgress(db: Db, input: { sessions: unknown[]; decisions: unknown[] }): Promise<SyncResponse> {
  const rejected: string[] = []
  const goodSessions: SessionRecord[] = []
  const goodDecisions: DecisionRecord[] = []
  for (const item of input.sessions) {
    const parsed = sessionSchema.safeParse(item)
    if (parsed.success) goodSessions.push(parsed.data)
    else rejected.push(idOf(item) ?? '')
  }
  for (const item of input.decisions) {
    const parsed = decisionSchema.safeParse(item)
    if (parsed.success) goodDecisions.push(parsed.data)
    else rejected.push(idOf(item) ?? '')
  }

  return db.transaction(async (tx) => {
    await lockSaves(tx)

    for (const s of goodSessions) {
      const endedAt = s.endedAt ? new Date(s.endedAt) : null
      await tx
        .insert(sessions)
        .values({ id: s.id, mode: s.mode, startedAt: new Date(s.startedAt), endedAt })
        .onConflictDoUpdate({ target: sessions.id, set: { endedAt: sql`coalesce(excluded.ended_at, ${sessions.endedAt})` } })
    }

    // An answer whose session never arrived still counts, so give it one.
    const orphans = new Map(goodDecisions.map((d) => [d.sessionId, d]))
    if (orphans.size > 0) {
      await tx
        .insert(sessions)
        .values([...orphans.values()].map((d) => ({ id: d.sessionId, mode: d.mode, startedAt: new Date(d.createdAt) })))
        .onConflictDoNothing()

      const added = await tx
        .insert(decisions)
        .values(goodDecisions.map((d) => ({ ...d, createdAt: new Date(d.createdAt), eloBefore: 0, eloAfter: 0 })))
        .onConflictDoNothing()
        .returning({ mode: decisions.mode, createdAt: decisions.createdAt })
      const { startElo } = await readSettings(tx)
      for (const mode of MODES) {
        const times = added.filter((d) => d.mode === mode).map((d) => d.createdAt.getTime())
        if (times.length > 0) await recompute(tx, mode, startElo, new Date(Math.min(...times)))
      }
    }

    // Read back what is really there instead of trusting the inserts.
    const stored = goodDecisions.length
      ? await tx.select({ id: decisions.id }).from(decisions).where(inArray(decisions.id, goodDecisions.map((d) => d.id)))
      : []
    return {
      saved: [...goodSessions.map((s) => s.id), ...stored.map((d) => d.id)],
      rejected: rejected.filter(Boolean),
      ...(await readState(tx)),
    }
  })
}
