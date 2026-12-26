import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { addChartSet, listChartSets } from '@/server/settings'
import { MAX_IMPORT_BYTES, readSolverSet } from '@/server/solver-import'

export async function GET() {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  return Response.json(await withDb(listChartSets))
}

/** Imports a solver set. One problem anywhere means nothing is stored. */
export async function POST(request: Request) {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const text = await request.text()
  if (text.length > MAX_IMPORT_BYTES) {
    return Response.json({ problems: [{ message: `The file is larger than ${MAX_IMPORT_BYTES / 1e6} MB.` }] }, { status: 422 })
  }
  const result = readSolverSet(text)
  if ('problems' in result) return Response.json(result, { status: 422 })
  return Response.json(await withDb((db) => addChartSet(db, result.set)), { status: 201 })
}
