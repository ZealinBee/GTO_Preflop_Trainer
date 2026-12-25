'use client'

import { usePathname } from 'next/navigation'
import { Suspense, useEffect } from 'react'
import { progress, useProgress } from '@/client/useProgress'
import { Home } from './Home'
import { Trainer } from './Trainer'

/**
 * Home and the drill live in one component and switch without asking the server,
 * so training works, and starts at once, with no connection.
 */
export function App() {
  const path = usePathname()
  const { locked } = useProgress()
  useEffect(() => void progress().flush(), [])

  const training = path === '/train'
  useEffect(() => {
    // Never throw someone out of a session. The answers are safe on the device.
    if (locked && !training) window.location.assign('/unlock')
  }, [locked, training])

  return training ? (
    <Suspense fallback={null}>
      <Trainer onLeave={() => window.history.replaceState(null, '', '/')} />
    </Suspense>
  ) : (
    <Home onTrain={() => window.history.pushState(null, '', '/train')} />
  )
}
