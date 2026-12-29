'use client'

import { useEffect, useState } from 'react'
import { compileFlops, type FlopSet, type RawFlops } from '../engine/flop'

const RETRY_MS = 5_000
let loaded: FlopSet | undefined
let loading: Promise<FlopSet> | undefined

/** The solved flops come in a file of their own, so the rest of the app does not wait for them. */
export function loadFlops(): Promise<FlopSet> {
  loading ??= import('../../data/flops.json').then(
    (file) => (loaded = compileFlops(file.default as RawFlops)),
    (error: unknown) => {
      loading = undefined
      throw error
    },
  )
  return loading
}

/** Undefined until the file is here. Keeps trying, so it recovers when the connection does. */
export function useFlops(): FlopSet | undefined {
  const [flops, setFlops] = useState(loaded)
  useEffect(() => {
    if (flops) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const attempt = () => {
      loadFlops().then(
        (set) => !stopped && setFlops(set),
        () => {
          if (!stopped) timer = setTimeout(attempt, RETRY_MS)
        },
      )
    }
    attempt()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [flops])
  return flops
}
