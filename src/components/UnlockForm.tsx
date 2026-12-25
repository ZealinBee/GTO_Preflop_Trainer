'use client'

import { useState, type FormEvent } from 'react'
import { APP_NAME } from '@/config'
import { primaryButton } from './ui'

async function problemWith(response: Response): Promise<string> {
  if (response.status === 401) return 'That passcode is not right.'
  if (response.status === 429) {
    const { seconds } = (await response.json()) as { seconds: number }
    const minutes = Math.ceil(seconds / 60)
    return `Too many tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, then try again.`
  }
  return 'The passcode could not be checked. Try again in a moment.'
}

export function UnlockForm() {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setBusy(true)
    setProblem('')
    try {
      const response = await fetch('/api/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: new FormData(e.currentTarget).get('passcode') }),
      })
      // A full load, so the pages are fetched again with the new cookie.
      if (response.ok) return window.location.assign('/')
      setProblem(await problemWith(response))
    } catch {
      setProblem('There is no connection. Try again when you are online.')
    }
    setBusy(false)
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[480px] flex-col px-4 pt-[calc(28px+env(safe-area-inset-top))]">
      <h1 className="text-[22px] font-[650] tracking-[-0.01em]">{APP_NAME}</h1>
      <form onSubmit={submit} className="mt-6">
        <label htmlFor="passcode" className="text-[15px] font-semibold text-muted">
          Passcode
        </label>
        <input
          id="passcode"
          name="passcode"
          type="password"
          autoComplete="current-password"
          autoFocus
          required
          aria-describedby="problem"
          className="mt-2 block h-14 w-full rounded-xl bg-surface px-4 text-[18px] inset-ring inset-ring-edge"
        />
        <p id="problem" role="alert" className="min-h-11 py-3 text-[15px] leading-[1.35]">
          {problem}
        </p>
        <button type="submit" disabled={busy} className={`${primaryButton} disabled:opacity-60`}>
          {busy ? 'Checking' : 'Unlock'}
        </button>
      </form>
    </main>
  )
}
