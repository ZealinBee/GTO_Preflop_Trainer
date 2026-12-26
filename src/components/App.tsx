'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { progress, useProgress } from '@/client/useProgress'
import { Charts } from './Charts'
import { Home } from './Home'
import { Stats } from './Stats'
import { Trainer } from './Trainer'

/**
 * Every screen lives in one component and switches without asking the server,
 * so training works, and starts at once, with no connection.
 */
export function App() {
  const path = usePathname()
  const chartId = useSearchParams().get('chart') ?? undefined
  const { locked } = useProgress()
  useEffect(() => void progress().flush(), [])

  const training = path === '/train'
  useEffect(() => {
    // Never throw someone out of a session. The answers are safe on the device.
    if (locked && !training) window.location.assign('/unlock')
  }, [locked, training])

  if (training) {
    return (
      <Suspense fallback={null}>
        <Trainer onLeave={() => window.history.replaceState(null, '', '/')} />
      </Suspense>
    )
  }
  if (path === '/stats') return <Stats />
  if (path === '/charts') return <Charts key={chartId} startAt={chartId} />
  return <Home />
}
