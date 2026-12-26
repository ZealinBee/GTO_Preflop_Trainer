import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { readStats } from '@/server/stats'
import { MODES, type Mode } from '@/sync'

export async function GET(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const mode = new URL(request.url).searchParams.get('mode') as Mode
  if (!MODES.includes(mode)) return Response.json({ error: 'bad_request' }, { status: 400 })
  return Response.json(await withDb((db) => readStats(db, mode)))
}
