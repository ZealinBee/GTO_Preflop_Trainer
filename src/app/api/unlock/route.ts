import { hashSource, passcodeMatches, startSession } from '@/server/auth'
import { withDb } from '@/server/db'
import { tryLogin } from '@/server/login-limit'

export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null)
  const passcode = (body as { passcode?: unknown } | null)?.passcode
  if (typeof passcode !== 'string' || passcode.length > 200) return Response.json({ error: 'bad_request' }, { status: 400 })

  const address = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown'
  const result = await withDb((db) => tryLogin(db, hashSource(address), () => passcodeMatches(passcode)))
  if (result.ok) {
    await startSession()
    return Response.json({ ok: true })
  }
  if (result.retryInMs === undefined) return Response.json({ error: 'wrong' }, { status: 401 })
  const seconds = Math.ceil(result.retryInMs / 1000)
  return Response.json({ error: 'wait', seconds }, { status: 429, headers: { 'Retry-After': String(seconds) } })
}
