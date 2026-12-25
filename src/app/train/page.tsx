import { Suspense } from 'react'
import { Trainer } from '@/components/Trainer'

export default function TrainPage() {
  return (
    <Suspense fallback={null}>
      <Trainer />
    </Suspense>
  )
}
