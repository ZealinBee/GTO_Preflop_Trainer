'use client'

import { useSyncExternalStore } from 'react'
import { DEFAULT_SETTINGS, MODES, type Mode, type State, type SyncRequest, type SyncResponse } from '../sync'
import { LockedError, Progress, type Snapshot } from './progress'

async function send(batch: SyncRequest): Promise<SyncResponse> {
  const response = await fetch('/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch),
    // Lets the last answers finish sending after the app is closed.
    keepalive: batch.decisions.length <= 40,
    signal: AbortSignal.timeout(20_000),
  })
  if (response.status === 401) throw new LockedError()
  if (!response.ok) throw new Error(`Saving failed with ${response.status}`)
  return (await response.json()) as SyncResponse
}

/** Calls an endpoint that changes something and answers with the new state, then takes that state over. */
export async function change(path: string, init: RequestInit): Promise<Response> {
  const response = await fetch(path, { ...init, signal: AbortSignal.timeout(30_000) })
  if (response.status === 401) window.location.assign('/unlock')
  if (response.ok) progress().adopt((await response.clone().json()) as State)
  return response
}

let shared: Progress | undefined

export function progress(): Progress {
  if (!shared) {
    const created = (shared = new Progress(window.localStorage, send))
    window.addEventListener('online', () => void created.flush())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && created.snapshot().waiting > 0) void created.flush()
    })
  }
  return shared
}

const NOTHING: Snapshot = {
  settings: DEFAULT_SETTINGS,
  ratings: undefined, memory: undefined, flopMemory: undefined, waiting: 0, stuck: false, locked: false }

export const useProgress = (): Snapshot =>
  useSyncExternalStore(
    (listener) => progress().subscribe(listener),
    () => progress().snapshot(),
    () => NOTHING,
  )

const MODE_KEY = 'preflop.mode'
const modeListeners = new Set<() => void>()

/** The mode Train starts, which is whichever was used last on this device. */
export function lastMode(): Mode {
  try {
    const stored = window.localStorage.getItem(MODE_KEY)
    return MODES.find((m) => m === stored) ?? 'spots'
  } catch {
    return 'spots'
  }
}

export function setLastMode(mode: Mode): void {
  try {
    window.localStorage.setItem(MODE_KEY, mode)
  } catch { /* it is only a convenience */ }
  for (const listener of modeListeners) listener()
}

export const useLastMode = (): Mode =>
  useSyncExternalStore(
    (listener) => {
      modeListeners.add(listener)
      return () => modeListeners.delete(listener)
    },
    lastMode,
    () => 'spots',
  )

/** `crypto.randomUUID` is missing on plain http, which is how the app runs on a local network. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = ((bytes[6] as number) & 0x0f) | 0x40
  bytes[8] = ((bytes[8] as number) & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-')
}
