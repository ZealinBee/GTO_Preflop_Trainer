import 'server-only'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { env } from './env'
import * as schema from './schema'

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>

const cache = globalThis as { localDb?: Promise<Db> }

/** `pglite:./folder` or `pglite:memory` runs Postgres inside the server, for local use and tests. */
async function openLocal(url: string): Promise<Db> {
  const [{ PGlite }, { drizzle }, { migrate }] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ])
  const path = url.slice('pglite:'.length)
  const db = drizzle({ client: new PGlite(path === 'memory' ? undefined : path), schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  return db
}

/**
 * Runs `work` with a database. Neon gets a fresh connection each time, because one kept open
 * goes stale while a serverless function sleeps.
 */
export async function withDb<T>(work: (db: Db) => Promise<T>): Promise<T> {
  const url = env.databaseUrl
  if (url.startsWith('pglite:')) return work(await (cache.localDb ??= openLocal(url)))

  const [{ Pool }, { drizzle }] = await Promise.all([
    import('@neondatabase/serverless'),
    import('drizzle-orm/neon-serverless'),
  ])
  const pool = new Pool({ connectionString: url, max: 1 })
  try {
    return await work(drizzle({ client: pool, schema }))
  } finally {
    await pool.end()
  }
}
