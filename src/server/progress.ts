import { and, asc, count, desc, eq, gte, inArray, lt, lte, sql } from 'drizzle-orm'
import { NEW_RATING, rate, type Rating } from '../engine/elo'
import { EMPTY_MEMORY, RECENT, remember, type Memory } from '../engine/memory'
import { decisionSchema, MODES, sessionSchema, type DecisionRecord, type Mode, type SessionRecord, type SyncResponse } from '../sync'
import type { Db } from './db'
import { decisions, sessions } from './schema'

/** Any fixed number. Makes saves queue up, so two at once cannot work out the rating from the same start. */
const SAVE_LOCK = 71001

const idOf = (item: unknown): string | undefined => {
  const id = (item as { id?: unknown } | null)?.id
  return typeof id === 'string' ? id : undefined
}

async function ratingBefore(db: Db, mode: Mode, before?: Date): Promise<Rating> {
  const earlier = before ? and(eq(decisions.mode, mode), lt(decisions.createdAt, before)) : eq(decisions.mode, mode)
  const [last] = await db
    .select({ elo: decisions.eloAfter })
    .from(decisions)
    .where(earlier)
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(1)
  const [rated] = await db.select({ n: count() }).from(decisions).where(and(earlier, eq(decisions.isReplay, false)))
  return { elo: last?.elo ?? NEW_RATING.elo, count: rated?.n ?? 0 }
}

/** Replays the rating from `from` onwards, in the order the answers were given. */
async function recompute(db: Db, mode: Mode, from: Date): Promise<void> {
  let rating = await ratingBefore(db, mode, from)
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
async function memoryOf(db: Db, mode: Mode): Promise<Memory> {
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
    .where(and(eq(decisions.mode, mode), eq(decisions.isReplay, false)))
    .as('ranked')
  const rows = await db.select().from(ranked).where(lte(ranked.age, RECENT)).orderBy(asc(ranked.createdAt), asc(ranked.id))
  return rows.reduce(remember, EMPTY_MEMORY)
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
    await tx.execute(sql`select pg_advisory_xact_lock(${SAVE_LOCK})`)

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
      for (const mode of MODES) {
        const times = added.filter((d) => d.mode === mode).map((d) => d.createdAt.getTime())
        if (times.length > 0) await recompute(tx, mode, new Date(Math.min(...times)))
      }
    }

    // Read back what is really there instead of trusting the inserts.
    const stored = goodDecisions.length
      ? await tx.select({ id: decisions.id }).from(decisions).where(inArray(decisions.id, goodDecisions.map((d) => d.id)))
      : []
    return {
      saved: [...goodSessions.map((s) => s.id), ...stored.map((d) => d.id)],
      rejected: rejected.filter(Boolean),
      ratings: { spots: await ratingBefore(tx, 'spots'), hands: await ratingBefore(tx, 'hands') },
      memory: await memoryOf(tx, 'spots'),
    }
  })
}
