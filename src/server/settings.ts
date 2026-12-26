import { desc, eq, sql } from 'drizzle-orm'
import type { SolverSet } from '../engine/solver'
import { MODES, type ChartSetInfo, type Settings, type SettingsPatch, type State } from '../sync'
import type { Db } from './db'
import { lockSaves, readState, recompute } from './progress'
import { chartSets, settings } from './schema'
import { readSettings, SETTINGS_ID } from './settings-row'

async function write(tx: Db, next: Settings): Promise<void> {
  const row = { ...next, updatedAt: new Date() }
  await tx.insert(settings).values({ id: SETTINGS_ID, ...row }).onConflictDoUpdate({ target: settings.id, set: row })
}

/** Returns undefined when the change makes no sense, such as solver mode with no set. */
export async function changeSettings(db: Db, patch: SettingsPatch): Promise<State | undefined> {
  return db.transaction(async (tx) => {
    await lockSaves(tx)
    const before = await readSettings(tx)
    const next = { ...before, ...patch }
    if (patch.activeSetId) {
      const [found] = await tx.select({ id: chartSets.id }).from(chartSets).where(eq(chartSets.id, patch.activeSetId))
      if (!found) return undefined
    }
    if (next.chartMode === 'solver' && !next.activeSetId) return undefined
    await write(tx, next)
    if (next.startElo !== before.startElo) {
      for (const mode of MODES) await recompute(tx, mode, next.startElo, new Date(0))
    }
    return readState(tx)
  })
}

export async function listChartSets(db: Db): Promise<ChartSetInfo[]> {
  const rows = await db
    .select({
      id: chartSets.id,
      name: chartSets.name,
      spots: sql<number>`jsonb_array_length(${chartSets.data}->'spots')`.mapWith(Number),
      createdAt: chartSets.createdAt,
    })
    .from(chartSets)
    .orderBy(desc(chartSets.createdAt))
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
}

export async function readChartSet(db: Db, id: string): Promise<SolverSet | undefined> {
  const [row] = await db.select({ data: chartSets.data }).from(chartSets).where(eq(chartSets.id, id))
  return row?.data
}

/** Stores a checked set and picks it, without switching the mode. */
export async function addChartSet(db: Db, data: SolverSet): Promise<State> {
  return db.transaction(async (tx) => {
    await lockSaves(tx)
    const [row] = await tx.insert(chartSets).values({ name: data.name, kind: 'solver', data }).returning({ id: chartSets.id })
    const before = await readSettings(tx)
    if (before.chartMode === 'simplified') await write(tx, { ...before, activeSetId: row!.id })
    return readState(tx)
  })
}

/** Answers graded by the set stay in the history. */
export async function deleteChartSet(db: Db, id: string): Promise<State> {
  return db.transaction(async (tx) => {
    await lockSaves(tx)
    const before = await readSettings(tx)
    if (before.activeSetId === id) await write(tx, { ...before, chartMode: 'simplified', activeSetId: null })
    await tx.delete(chartSets).where(eq(chartSets.id, id))
    return readState(tx)
  })
}
