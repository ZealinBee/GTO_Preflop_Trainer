import { notFound } from 'next/navigation'
import { App } from '@/components/App'
import { requireUnlocked } from '@/server/auth'

/** Addresses for reloads and shared links. Once open, the app switches between them by itself. */
const VIEWS = ['train', 'stats', 'charts', 'settings']

export default async function ViewPage({ params }: { params: Promise<{ view: string }> }) {
  await requireUnlocked()
  if (!VIEWS.includes((await params).view)) notFound()
  return <App />
}
