import { App } from '@/components/App'
import { requireUnlocked } from '@/server/auth'

export default async function TrainPage() {
  await requireUnlocked()
  return <App />
}
