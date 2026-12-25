import { redirect } from 'next/navigation'
import { UnlockForm } from '@/components/UnlockForm'
import { isUnlocked } from '@/server/auth'

export default async function UnlockPage() {
  if (await isUnlocked()) redirect('/')
  return <UnlockForm />
}
