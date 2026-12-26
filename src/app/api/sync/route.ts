import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { saveProgress } from '@/server/progress'
import { syncSchema } from '@/sync-schema'

/** Saves answers and returns the current ratings. An empty batch just returns the ratings. */
export async function POST(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const batch = syncSchema.safeParse(await request.json().catch(() => null))
  if (!batch.success) return Response.json({ error: 'bad_request' }, { status: 400 })
  return Response.json(await withDb((db) => saveProgress(db, batch.data)))
}
