import { asc, eq, gt, lt, sql } from 'drizzle-orm'
import type { Db } from './db'
import { loginAttempts } from './schema'

const MINUTE = 60_000
export const LOGIN_LIMIT = { windowMs: 15 * MINUTE, perSource: 5, overall: 50 } as const

const LOGIN_LOCK = 71002

export type LoginResult = { ok: true } | { ok: false; retryInMs?: number }

/**
 * Checks a passcode, allowing a few wrong tries per address and a larger number overall.
 * The try is counted before the check, inside a lock, so firing many at once gains nothing.
 */
export async function tryLogin(db: Db, source: string, matches: () => boolean, now = new Date()): Promise<LoginResult> {
  const since = new Date(now.getTime() - LOGIN_LIMIT.windowMs)
  const blockedUntil = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOGIN_LOCK})`)
    await tx.delete(loginAttempts).where(lt(loginAttempts.createdAt, since))
    const recent = await tx.select().from(loginAttempts).where(gt(loginAttempts.createdAt, since)).orderBy(asc(loginAttempts.createdAt))
    const mine = recent.filter((a) => a.source === source)
    const over = mine.length >= LOGIN_LIMIT.perSource ? mine : recent.length >= LOGIN_LIMIT.overall ? recent : undefined
    if (over?.[0]) return over[0].createdAt.getTime() + LOGIN_LIMIT.windowMs
    await tx.insert(loginAttempts).values({ source, createdAt: now })
    return undefined
  })
  if (blockedUntil !== undefined) return { ok: false, retryInMs: blockedUntil - now.getTime() }
  if (!matches()) return { ok: false }
  await db.delete(loginAttempts).where(eq(loginAttempts.source, source))
  return { ok: true }
}
