'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { CHART_SET, charts } from '../charts'
import type { ChartSet } from '../engine/charts'
import { compileSolverSet, solverKey, type SolverSet } from '../engine/solver'
import { useProgress } from './useProgress'

/** One solver set is kept on the device, so solver mode works with no connection. */
const STORED = 'preflop.solver'
const RETRY_MS = 10_000

export interface ActiveCharts {
  set: ChartSet
  /** Saved with every answer these charts grade. */
  key: string
  /** Only solver sets have a name. */
  name?: string
}

export const SIMPLIFIED: ActiveCharts = { set: charts, key: CHART_SET }

let solver: { id: string; active: ActiveCharts } | undefined
const listeners = new Set<() => void>()

function keep(id: string, data: SolverSet): void {
  solver = { id, active: { set: compileSolverSet(data, charts), key: solverKey(id), name: data.name } }
}

function solverCharts(id: string): ActiveCharts | undefined {
  if (solver?.id === id) return solver.active
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORED) ?? 'null') as { id: string; data: SolverSet } | null
    if (stored?.id === id) keep(id, stored.data)
  } catch { /* damaged or blocked, so it is downloaded again */ }
  return solver?.id === id ? solver.active : undefined
}

async function download(id: string): Promise<void> {
  const response = await fetch(`/api/chart-sets/${id}`, { signal: AbortSignal.timeout(30_000) })
  if (!response.ok) throw new Error(`The solver set failed with ${response.status}`)
  const data = (await response.json()) as SolverSet
  keep(id, data)
  try {
    window.localStorage.setItem(STORED, JSON.stringify({ id, data }))
  } catch { /* too big to keep, so it lasts until the app closes */ }
  for (const listener of listeners) listener()
}

/** The solver set to grade with, or undefined when single spots use the simplified charts. */
const wantedId = ({ settings }: ReturnType<typeof useProgress>) =>
  settings.chartMode === 'solver' ? (settings.activeSetId ?? undefined) : undefined

/** The charts that grade single spots now. Undefined while a solver set is still to be downloaded. */
export function useActiveCharts(): ActiveCharts | undefined {
  const id = wantedId(useProgress())
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => (id ? solverCharts(id) : SIMPLIFIED),
    () => SIMPLIFIED,
  )
}

/** Fetches the solver set as soon as it is needed, and keeps trying until it arrives. */
export function useSolverDownload(): void {
  const id = wantedId(useProgress())
  useEffect(() => {
    if (!id || solverCharts(id)) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const attempt = () => {
      clearTimeout(timer)
      download(id).catch(() => {
        if (!stopped) timer = setTimeout(attempt, RETRY_MS)
      })
    }
    attempt()
    window.addEventListener('online', attempt)
    return () => {
      stopped = true
      clearTimeout(timer)
      window.removeEventListener('online', attempt)
    }
  }, [id])
}
