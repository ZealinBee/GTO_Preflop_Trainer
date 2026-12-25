'use client'

import { useRouter } from 'next/navigation'
import { use, useEffect, useReducer, useRef, useState, type MouseEvent } from 'react'
import { browser } from 'react-dom'
import { charts } from '@/charts'
import { DRILL } from '@/config'
import type { Action } from '@/engine/charts'
import { explain, situation } from '@/engine/explain'
import { createRng } from '@/engine/rng'
import { createSession } from '@/engine/session'
import type { Spot } from '@/engine/spots'
import { ActionBar } from './ActionBar'
import { HeroCards } from './Cards'
import { Feedback } from './Feedback'
import { Summary } from './Summary'
import { SpotStrip, Table } from './Table'

/** `?seed=` makes a session repeatable, for tests. */
function newSeed(): number {
  const seed = new URLSearchParams(window.location.search).get('seed')
  return seed ? Number(seed) : (crypto.getRandomValues(new Uint32Array(1))[0] as number)
}

/** Deals random questions, so it only renders in the browser. Nothing is saved until milestone 3. */
export function Trainer() {
  use(browser('Questions are random, so the server has nothing to render.'))
  const [seed, setSeed] = useState(newSeed)
  return <Drill key={seed} seed={seed} onRestart={() => setSeed((s) => s + 1)} />
}

/**
 * deciding -> right -> (next question, or sheet if tapped)
 * deciding -> reveal -> sheet -> next question
 */
type Phase = 'deciding' | 'right' | 'reveal' | 'sheet' | 'over'
interface State {
  phase: Phase
  answers: Action[]
}
type Event =
  | { type: 'answer'; action: Action; correct: Action; index: number }
  | { type: 'sheet' }
  | { type: 'next'; index: number; length: number }
  | { type: 'end' }

function reduce(state: State, event: Event): State {
  const { phase, answers } = state
  switch (event.type) {
    case 'answer':
      if (phase !== 'deciding' || event.index !== answers.length) return state
      return { phase: event.action === event.correct ? 'right' : 'reveal', answers: [...answers, event.action] }
    case 'sheet':
      return phase === 'right' || phase === 'reveal' ? { ...state, phase: 'sheet' } : state
    case 'next':
      // The index check drops a second "next" for the same question, such as a key press and its click.
      if ((phase !== 'right' && phase !== 'sheet') || event.index !== answers.length - 1) return state
      return { ...state, phase: answers.length === event.length ? 'over' : 'deciding' }
    case 'end':
      return { ...state, phase: 'over' }
  }
}

function Drill({ seed, onRestart }: { seed: number; onRestart: () => void }) {
  const router = useRouter()
  const [spots] = useState(() => createSession(charts, createRng(seed), DRILL.sessionLength, DRILL))
  const [{ phase, answers }, send] = useReducer(reduce, { phase: 'deciding', answers: [] })
  const sheetOpenedAt = useRef(0)

  const index = phase === 'deciding' ? answers.length : answers.length - 1
  const spot = spots[index] as Spot
  const chosen = answers[index]

  const answer = (action: Action) => send({ type: 'answer', action, correct: spot.correct, index })
  const next = () => {
    if (phase === 'sheet' && performance.now() - sheetOpenedAt.current < DRILL.nextGuardMs) return
    send({ type: 'next', index, length: spots.length })
  }

  useEffect(() => {
    if (phase === 'sheet') sheetOpenedAt.current = performance.now()
    if (phase === 'right') {
      const timer = setTimeout(() => send({ type: 'next', index, length: spots.length }), DRILL.rightMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'reveal') {
      const timer = setTimeout(() => send({ type: 'sheet' }), DRILL.revealMs)
      return () => clearTimeout(timer)
    }
  }, [phase, index, spots.length])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') {
        if (phase !== 'right' && phase !== 'sheet') return
        e.preventDefault()
        next()
        return
      }
      const pressed = e.key.toLowerCase()
      const option = spot?.legal.find(({ action }) => (action === 'check' ? 'c' : action[0]) === pressed)
      if (phase === 'deciding' && option) answer(option.action)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (phase === 'over') {
    return <Summary answers={answers.map((a, i) => ({ spot: spots[i] as Spot, chosen: a }))} onRestart={onRestart} />
  }

  const chart = charts.byId(spot.chartId)
  const sheet = phase === 'sheet'
  const { event, rest } = situation(spot)
  const close = (e: MouseEvent) => {
    e.stopPropagation()
    if (answers.length) send({ type: 'end' })
    else router.push('/')
  }

  return (
    // While a right answer is showing, a tap anywhere stops the clock and opens the explanation.
    <main
      onClick={() => phase === 'right' && send({ type: 'sheet' })}
      className="mx-auto flex h-dvh max-w-[480px] flex-col overflow-hidden pt-[env(safe-area-inset-top)] wide:max-w-[940px]"
    >
      <header className={`shrink-0 ${sheet ? 'tiny:narrow:hidden' : ''}`}>
        <div className="flex h-11 items-center justify-between pr-1.5 pl-4">
          <p className="text-[15px] text-dim">
            <span className="font-semibold text-ink">{index + 1}</span> of {spots.length}
          </p>
          <button type="button" aria-label="End session" onClick={close} className="grid size-11 place-items-center text-muted">
            <svg viewBox="0 0 18 18" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l10 10M14 4L4 14" />
            </svg>
          </button>
        </div>
        <div className="mx-4 h-0.5 bg-raised">
          <div className="h-full bg-muted" style={{ width: `${(answers.length / spots.length) * 100}%` }} />
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col wide:grid wide:max-h-[860px] wide:grid-cols-[430px_1fr] wide:gap-8">
        <div className={`flex min-h-0 flex-1 flex-col ${sheet ? 'narrow:hidden' : ''}`}>
          <Table table={spot.table} hero={spot.lineup.hero} profileOf={() => 'regular'} />
          <HeroCards key={index} cards={spot.cards} />
          <p aria-live="polite" className="grid min-h-13 shrink-0 place-items-center px-4 text-center text-[15px] leading-[1.35] text-pretty text-muted">
            {phase === 'right' ? (
              <span><b className="font-semibold text-ink">Right.</b> {explain(chart, spot).verdict}</span>
            ) : (
              <span><b className="font-semibold text-ink">{event}</b> {rest}</span>
            )}
          </p>
          <ActionBar legal={spot.legal} lit={phase === 'deciding' ? undefined : spot.correct} onChoose={answer} />
        </div>
        {sheet && chosen && (
          <>
            <SpotStrip table={spot.table} hero={spot.lineup.hero} />
            <Feedback
              spot={spot}
              chart={chart}
              chosen={chosen}
              nextLabel={index + 1 === spots.length ? 'Finish' : 'Next'}
              onNext={next}
            />
          </>
        )}
      </div>
    </main>
  )
}
