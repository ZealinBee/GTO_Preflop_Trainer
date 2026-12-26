import { and, asc, eq, gt, or } from 'drizzle-orm'
import type { Db } from './db'
import { chartSets, decisions, sessions } from './schema'
import { readSettings } from './settings-row'

const PAGE = 1000

/**
 * All of the owner's data as one JSON document, in pieces, so a long history never has to fit in one
 * response. Passcode tries are left out: they are not training data.
 */
export async function* exportJson(db: Db, now = new Date()): AsyncGenerator<string> {
  yield `{"exportedAt":${JSON.stringify(now)},"settings":${JSON.stringify(await readSettings(db))}`
  yield `,"chartSets":${JSON.stringify(await db.select().from(chartSets).orderBy(asc(chartSets.createdAt)))}`
  yield `,"sessions":${JSON.stringify(await db.select().from(sessions).orderBy(asc(sessions.startedAt)))}`

  yield ',"decisions":['
  let last: { createdAt: Date; id: string } | undefined
  for (;;) {
    const page = await db
      .select()
      .from(decisions)
      .where(last && or(gt(decisions.createdAt, last.createdAt), and(eq(decisions.createdAt, last.createdAt), gt(decisions.id, last.id))))
      .orderBy(asc(decisions.createdAt), asc(decisions.id))
      .limit(PAGE)
    if (page.length > 0) yield (last ? ',' : '') + page.map((row) => JSON.stringify(row)).join(',\n')
    last = page.at(-1)
    if (page.length < PAGE) break
  }
  yield ']}\n'
}
