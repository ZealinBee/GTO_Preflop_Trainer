import { isUnlocked } from '@/server/auth'
import { withDb } from '@/server/db'
import { exportJson } from '@/server/export'

export async function GET() {
  if (!(await isUnlocked())) return Response.json({ error: 'locked' }, { status: 401 })
  const encoder = new TextEncoder()
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        await withDb(async (db) => {
          for await (const piece of exportJson(db)) controller.enqueue(encoder.encode(piece))
        })
        controller.close()
      } catch (error) {
        // Breaks the download, so a half-written file is never mistaken for a backup.
        controller.error(error)
      }
    },
  })
  const day = new Date().toISOString().slice(0, 10)
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="preflop-trainer-${day}.json"`,
      'Cache-Control': 'no-store',
    },
  })
}
