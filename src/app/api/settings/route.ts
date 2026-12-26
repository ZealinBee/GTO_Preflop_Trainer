import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { changeSettings } from '@/server/settings'
import { settingsPatchSchema } from '@/sync-schema'

export async function PATCH(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const patch = settingsPatchSchema.safeParse(await request.json().catch(() => null))
  if (!patch.success) return Response.json({ error: 'bad_request' }, { status: 400 })
  const state = await withDb((db) => changeSettings(db, patch.data))
  return state ? Response.json(state) : Response.json({ error: 'no_set' }, { status: 409 })
}
