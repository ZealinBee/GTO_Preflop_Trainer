import { z } from 'zod'
import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { deleteChartSet, readChartSet } from '@/server/settings'

interface Context {
  params: Promise<{ id: string }>
}
const missing = () => Response.json({ error: 'not_found' }, { status: 404 })

export async function GET(_request: Request, { params }: Context) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return missing()
  const set = await withDb((db) => readChartSet(db, id))
  return set ? Response.json(set) : missing()
}

export async function DELETE(_request: Request, { params }: Context) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const { id } = await params
  if (!z.uuid().safeParse(id).success) return missing()
  return Response.json(await withDb((db) => deleteChartSet(db, id)))
}
