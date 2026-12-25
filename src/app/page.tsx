import { App } from '@/components/App'
import { requireUnlocked } from '@/server/auth'

export default async function HomePage() {
  await requireUnlocked()
  return <App />
}
