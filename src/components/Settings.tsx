import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { CHART_SET } from '@/charts'
import { change, progress, useProgress } from '@/client/useProgress'
import { SESSION_LENGTHS, START_ELO } from '@/config'
import type { Problem } from '@/engine/solver'
import type { ChartSetInfo, SettingsPatch } from '@/sync'
import { Screen } from './Screen'
import { Segmented } from './Segmented'
import { WaitingNote } from './WaitingNote'

const OFFLINE = 'That could not be saved. Check your connection and try again.'
const smallButton = 'h-11 shrink-0 rounded-[10px] px-4 text-[15px] font-[550] inset-ring inset-ring-edge disabled:opacity-50'
/** Enough to fix a file by, without filling the phone. */
const SHOWN_PROBLEMS = 20

export function Settings() {
  const { settings, ratings, stuck } = useProgress()
  const [error, setError] = useState('')

  const save = async (patch: SettingsPatch): Promise<boolean> => {
    setError('')
    try {
      const response = await change('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      if (response.ok) return true
    } catch { /* handled below */ }
    setError(OFFLINE)
    return false
  }

  // Showing the defaults here would pass them off as the owner's choices.
  if (!ratings) {
    return (
      <Screen path="/settings">
        <h1 className="pt-5 pb-4 text-[22px] leading-tight font-[650] tracking-[-0.01em]">Settings</h1>
        <p className="text-muted">{stuck ? 'Your settings appear once this phone is back online.' : 'Loading'}</p>
      </Screen>
    )
  }

  const reviewed = settings.reviewedCharts === CHART_SET
  return (
    <Screen path="/settings">
      <h1 className="pt-5 pb-4 text-[22px] leading-tight font-[650] tracking-[-0.01em]">Settings</h1>
      <p role="alert" className="text-[15px] not-empty:mb-4">
        {error}
      </p>

      <div className="grid gap-7 pb-6">
        <section>
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-[550]">{reviewed ? 'Charts reviewed' : 'Draft charts, not yet reviewed'}</h2>
              <p className="text-[13px] text-muted">The simplified charts are hand-built approximations, not solver output.</p>
            </div>
            <button type="button" className={smallButton} onClick={() => save({ reviewedCharts: reviewed ? null : CHART_SET })}>
              {reviewed ? 'Undo' : 'Mark reviewed'}
            </button>
          </div>
        </section>

        <SolverSection save={save} />

        <Group title="Decisions in a session">
          <Segmented
            label="Decisions in a session"
            options={SESSION_LENGTHS.map(String)}
            value={String(settings.sessionLength)}
            onChange={(n) => save({ sessionLength: Number(n) })}
          />
        </Group>

        <StartingRating key={settings.startElo} value={settings.startElo} save={save} />
        <Export />
      </div>
    </Screen>
  )
}

const Group = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-2 text-[15px] font-semibold text-muted">{title}</h2>
    {children}
  </section>
)

function SolverSection({ save }: { save: (patch: SettingsPatch) => Promise<boolean> }) {
  const { settings } = useProgress()
  const [sets, setSets] = useState<ChartSetInfo[]>()
  const [problems, setProblems] = useState<Problem[]>([])
  const [busy, setBusy] = useState(false)
  const [asking, setAsking] = useState<string>()
  const file = useRef<HTMLInputElement>(null)

  const refresh = async () => {
    const response = await fetch('/api/chart-sets', { signal: AbortSignal.timeout(20_000) }).catch(() => undefined)
    if (response?.ok) setSets((await response.json()) as ChartSetInfo[])
  }
  useEffect(() => void refresh(), [])

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = e.target.files ?? []
    if (!chosen) return
    setBusy(true)
    setProblems([])
    try {
      const response = await change('/api/chart-sets', { method: 'POST', body: await chosen.text() })
      if (response.status === 422) setProblems(((await response.json()) as { problems: Problem[] }).problems)
      else if (!response.ok) throw new Error()
      await refresh()
    } catch {
      setProblems([{ message: 'The file could not be sent. Check your connection and try again.' }])
    }
    // Lets the same file be chosen again after it is fixed.
    if (file.current) file.current.value = ''
    setBusy(false)
  }

  const remove = async (id: string) => {
    setAsking(undefined)
    await change(`/api/chart-sets/${id}`, { method: 'DELETE' }).catch(() => undefined)
    await refresh()
  }

  const noSet = settings.activeSetId === null
  return (
    <Group title="Spots are graded by">
      <Segmented
        label="Spots are graded by"
        options={['simplified', 'solver']}
        names={{ simplified: 'Simplified charts', solver: 'Solver set' }}
        value={settings.chartMode}
        disabled={noSet ? ['solver'] : []}
        onChange={(chartMode) => save({ chartMode })}
      />
      <p className="mt-2 text-[13px] text-muted">
        {noSet
          ? 'Import a solver set to use this mode.'
          : 'A solver set can mix actions, so some answers count as acceptable. Full hands always use the simplified charts.'}
      </p>

      {sets && sets.length > 0 && (
        <ul className="mt-3">
          {sets.map((set) => {
            const chosen = set.id === settings.activeSetId
            return (
              <li key={set.id} className="flex min-h-14 items-center justify-between gap-3 border-t border-line py-2">
                <span className="min-w-0">
                  <span className="block truncate leading-[1.3] font-[550]">{set.name}</span>
                  <span className="block text-[13px] text-muted">
                    {set.spots} {set.spots === 1 ? 'spot' : 'spots'}
                    {chosen && ', chosen'}
                  </span>
                </span>
                <span className="flex shrink-0 gap-2">
                  {asking === set.id ? (
                    <>
                      <button type="button" className={smallButton} onClick={() => setAsking(undefined)}>Keep</button>
                      <button type="button" className={smallButton} onClick={() => remove(set.id)}>Delete it</button>
                    </>
                  ) : (
                    <>
                      {!chosen && (
                        <button type="button" className={smallButton} aria-label={`Use ${set.name}`} onClick={() => save({ activeSetId: set.id })}>Use</button>
                      )}
                      <button type="button" className={smallButton} aria-label={`Delete ${set.name}`} onClick={() => setAsking(set.id)}>Delete</button>
                    </>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      )}

      <input ref={file} type="file" accept=".json,application/json" onChange={importFile} className="sr-only" tabIndex={-1} aria-label="Solver set file" />
      <button type="button" disabled={busy} className={`${smallButton} mt-3`} onClick={() => file.current?.click()}>
        {busy ? 'Importing' : 'Import a solver set'}
      </button>

      {problems.length > 0 && (
        <div role="alert" className="mt-4 text-[14px]" data-testid="import-problems">
          <p className="font-[650]">
            {problems.length === 1 ? '1 problem' : `${problems.length} problems`}. Nothing was imported.
          </p>
          <ul className="mt-2 grid gap-1.5 text-muted">
            {problems.slice(0, SHOWN_PROBLEMS).map((p, i) => (
              <li key={i} className="break-words">
                {(p.spot || p.hand) && <b className="font-semibold text-ink">{[p.spot, p.hand].filter(Boolean).join(', ')}: </b>}
                {p.message}
              </li>
            ))}
          </ul>
          {problems.length > SHOWN_PROBLEMS && <p className="mt-2">And {problems.length - SHOWN_PROBLEMS} more.</p>}
        </div>
      )}
    </Group>
  )
}

function StartingRating({ value, save }: { value: number; save: (patch: SettingsPatch) => Promise<boolean> }) {
  const [text, setText] = useState(String(value))
  const [busy, setBusy] = useState(false)
  const next = Number(text)
  const valid = Number.isInteger(next) && next >= START_ELO.min && next <= START_ELO.max

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid || next === value) return
    setBusy(true)
    await save({ startElo: next })
    setBusy(false)
  }
  return (
    <Group title="Starting rating">
      <form onSubmit={submit} className="flex gap-2">
        <input
          aria-label="Starting rating"
          aria-describedby="start-note"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="h-11 w-28 rounded-[10px] bg-surface px-3 text-[16px] inset-ring inset-ring-edge"
        />
        <button type="submit" disabled={busy || !valid || next === value} className={smallButton}>
          {busy ? 'Saving' : 'Save'}
        </button>
      </form>
      <p id="start-note" className="mt-2 text-[13px] text-muted">
        {valid
          ? 'Changing this works out both ratings again from your first answer.'
          : `Use a whole number from ${START_ELO.min} to ${START_ELO.max}.`}
      </p>
    </Group>
  )
}

function Export() {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const download = async () => {
    setBusy(true)
    setNote('')
    // Answers still on this phone belong in the file too.
    await progress().flush()
    const { waiting } = progress().snapshot()
    if (waiting > 0) {
      setNote('Some answers are not saved yet, so the file would be incomplete. Try again when you are online.')
    } else {
      const link = document.createElement('a')
      link.href = '/api/export'
      link.download = ''
      link.click()
    }
    setBusy(false)
  }
  return (
    <Group title="Your data">
      <WaitingNote />
      <button type="button" disabled={busy} className={smallButton} onClick={download}>
        Export everything as JSON
      </button>
      <p role="status" className="mt-2 text-[13px] text-muted">
        {note || 'Every session, answer, setting and solver set.'}
      </p>
    </Group>
  )
}
