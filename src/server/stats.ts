import { and, desc, eq } from 'drizzle-orm'
import { charts } from '../charts'
import { NODES, type Node } from '../engine/charts'
import { FLOP_NODES, HAND_TYPES, splitFlopChartId, typeOf } from '../engine/flop'
import { isMistake, questionId, splitId } from '../engine/memory'
import { POSITIONS, type Position } from '../engine/positions'
import { DEFAULT_SETTINGS, type Mode, type Settings, type Stats, type Tally } from '../sync'
import type { Db } from './db'
import { gradedBy } from './progress'
import { decisions } from './schema'
import { readChartSet } from './settings'
import { readSettings } from './settings-row'

/** Accuracy covers recent answers only, so it shows how things are going now. */
const RECENT_ANSWERS = 500
const SESSIONS = 30
const MISSED = 8

function tally<K>(rows: { credit: number }[], keyOf: (i: number) => K): Map<K, Tally> {
  const totals = new Map<K, Tally>()
  rows.forEach(({ credit }, i) => {
    const key = keyOf(i)
    const t = totals.get(key) ?? { right: 0, total: 0 }
    totals.set(key, { right: t.right + (isMistake(credit) ? 0 : 1), total: t.total + 1 })
  })
  return totals
}

export async function readStats(db: Db, mode: Mode): Promise<Stats> {
  // Full hands always use the simplified charts.
  const settings: Settings = mode === 'spots' ? await readSettings(db) : DEFAULT_SETTINGS
  const solver = settings.chartMode === 'solver' && settings.activeSetId ? await readChartSet(db, settings.activeSetId) : undefined
  const ends = db
    .selectDistinctOn([decisions.sessionId], { at: decisions.createdAt, elo: decisions.eloAfter })
    .from(decisions)
    .where(and(eq(decisions.mode, mode), eq(decisions.isReplay, false)))
    .orderBy(decisions.sessionId, desc(decisions.createdAt), desc(decisions.id))
    .as('ends')
  const ratings = await db.select().from(ends).orderBy(desc(ends.at)).limit(SESSIONS)

  const rows = await db
    .select({
      chartId: decisions.chartId,
      handClass: decisions.handClass,
      hero: decisions.heroPosition,
      credit: decisions.credit,
    })
    .from(decisions)
    .where(and(eq(decisions.mode, mode), eq(decisions.isReplay, false), gradedBy(settings)))
    .orderBy(desc(decisions.createdAt), desc(decisions.id))
    .limit(RECENT_ANSWERS)

  const nodeOf = new Map<string, Node>(
    solver ? solver.spots.map((s) => [s.id, s.node]) : [...charts.all].map(([id, c]) => [id, c.node]),
  )
  const flops = mode === 'flops'
  const nodes = tally(rows, (i) => (flops ? splitFlopChartId(rows[i]!.chartId).node : nodeOf.get(rows[i]!.chartId)))
  const types = tally(rows, (i) => (flops ? typeOf(rows[i]!.handClass, splitFlopChartId(rows[i]!.chartId).flop) : undefined))
  const positions = tally(rows, (i) => rows[i]!.hero as Position)
  const hands = tally(rows, (i) => questionId(rows[i]!.chartId, rows[i]!.handClass))

  return {
    ratings: ratings.reverse().map((r) => ({ at: r.at.toISOString(), elo: r.elo })),
    answers: rows.length,
    byNode: (flops ? FLOP_NODES : NODES).map((node) => ({ node, ...(nodes.get(node) ?? { right: 0, total: 0 }) })),
    byPosition: flops ? [] : POSITIONS.map((position) => ({ position, ...(positions.get(position) ?? { right: 0, total: 0 }) })),
    byType: flops ? HAND_TYPES.map((type) => ({ type, ...(types.get(type) ?? { right: 0, total: 0 }) })) : [],
    mostMissed: [...hands]
      .filter(([, t]) => t.right < t.total)
      .sort(([, a], [, b]) => b.total - b.right - (a.total - a.right) || a.right / a.total - b.right / b.total)
      .slice(0, MISSED)
      .map(([id, t]) => {
        const [chartId, handClass] = splitId(id)
        return { chartId, handClass, ...t }
      }),
  }
}
