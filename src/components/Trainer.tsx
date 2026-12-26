'use client'

import { use, useEffect, useEffectEvent, useReducer, useRef, useState, type MouseEvent } from 'react'
import { browser } from 'react-dom'
import { CHART_SET, charts } from '@/charts'
import { newId, progress } from '@/client/useProgress'
import { DRILL } from '@/config'
import type { Action } from '@/engine/charts'
import { difficultyOf, NEW_RATING, rate, type Rating } from '@/engine/elo'
import { explain, situation } from '@/engine/explain'
import { EMPTY_MEMORY } from '@/engine/memory'
import { createPicker, replayOf, type SpotSource } from '@/engine/picker'
import { createRng } from '@/engine/rng'
import type { Spot } from '@/engine/spots'
import { ActionBar } from './ActionBar'
import { HeroCards } from './Cards'
import { Feedback } from './Feedback'
import { Review, type Answer } from './Review'
import { SpotStrip, Table } from './Table'

/** `?seed=` makes a session repeatable, for tests. It also leaves history out of the choice of questions. */
const fixedSeed = () => new URLSearchParams(window.location.search).get('seed')

function newSeed(): number {
  const seed = fixedSeed()
  return seed ? Number(seed) : (crypto.getRandomValues(new Uint32Array(1))[0] as number)
}

interface Round {
  key: string
  sessionId: string
  startedAt: string
  source: SpotSource
  isReplay: boolean
}

interface Result {
  answers: Answer[]
  /** The rating just before the first answer, for the change shown in the review. */
  before: Rating | undefined
}

function newRound(seed: number): Round {
  const { memory = EMPTY_MEMORY, ratings } = progress().snapshot()
  const start = fixedSeed() ? { memory: EMPTY_MEMORY, rating: NEW_RATING } : { memory, rating: ratings?.spots ?? NEW_RATING }
  return {
    key: newId(),
    sessionId: newId(),
    startedAt: new Date().toISOString(),
    source: createPicker(charts, createRng(seed), { length: DRILL.sessionLength, ...start }, DRILL),
    isReplay: false,
  }
}

/** Runs a session, its review, and any replays. Deals random questions, so it only renders in the browser. */
export function Trainer({ onLeave }: { onLeave: () => void }) {
  use(browser('Questions are random, so the server has nothing to render.'))
  const [seed, setSeed] = useState(newSeed)
  const [round, setRound] = useState(() => newRound(seed))
  const [result, setResult] = useState<Result>()

  const start = (next: Round) => {
    setRound(next)
    setResult(undefined)
  }

  if (!result) {
    return (
      <Drill
        key={round.key}
        round={round}
        onEnd={(given) => {
          if (given.answers.length === 0) return onLeave()
          if (!round.isReplay) progress().saveSession({ id: round.sessionId, mode: 'spots', startedAt: round.startedAt, endedAt: new Date().toISOString() })
          void progress().flush()
          setResult(given)
        }}
      />
    )
  }

  const { answers, before } = result
  const { isReplay } = round
  const after = before && answers.reduce((r, a) => rate(r, { ...grade(a), isReplay }), before)
  return (
    <Review
      answers={answers}
      isReplay={isReplay}
      rating={before && after && !isReplay ? { from: before.elo, to: after.elo } : undefined}
      onReplay={(spots) => start({ ...round, key: newId(), source: replayOf(spots), isReplay: true })}
      onTrain={() => {
        setSeed(seed + 1)
        start(newRound(seed + 1))
      }}
      onLeave={onLeave}
    />
  )
}

/** The charts are simplified, so an answer is worth all or nothing. */
const grade = ({ spot, chosen }: Answer) => ({
  credit: chosen === spot.correct ? 1 : 0,
  difficulty: difficultyOf(spot.node, distanceOf(spot)),
})
const distanceOf = (spot: Spot) => (Number.isFinite(spot.distance) ? spot.distance : null)

function record({ sessionId, isReplay }: Round, answer: Answer, responseMs: number): void {
  const { spot, chosen } = answer
  progress().saveDecision({
    id: newId(),
    sessionId,
    handId: null,
    createdAt: new Date().toISOString(),
    mode: 'spots',
    chartSet: CHART_SET,
    chartId: spot.chartId,
    handClass: spot.hand,
    heroPosition: spot.lineup.hero,
    villainPosition: spot.lineup.villain ?? null,
    villainProfile: spot.lineup.villain ? 'regular' : null,
    chosenAction: chosen,
    correctAction: spot.correct,
    ...grade(answer),
    distance: distanceOf(spot),
    responseMs: Math.round(responseMs),
    isReplay,
  })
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

function Drill({ round, onEnd }: { round: Round; onEnd: (result: Result) => void }) {
  const { spots, length } = round.source
  const [{ phase, answers }, send] = useReducer(reduce, { phase: 'deciding', answers: [] })
  const sheetOpenedAt = useRef(0)
  const shownAt = useRef(0)
  /** Stops two taps in one frame from saving the same answer twice. */
  const answered = useRef(0)
  const before = useRef<Rating>(undefined)

  const index = phase === 'deciding' ? answers.length : answers.length - 1
  const spot = spots[index] as Spot
  const chosen = answers[index]

  const answer = (action: Action) => {
    if (phase !== 'deciding' || answered.current > index) return
    answered.current = index + 1
    if (index === 0) {
      before.current = progress().snapshot().ratings?.spots
      if (!round.isReplay) progress().saveSession({ id: round.sessionId, mode: 'spots', startedAt: round.startedAt, endedAt: null })
    }
    const given = { spot, chosen: action }
    record(round, given, performance.now() - shownAt.current)
    round.source.answer(grade(given).credit)
    send({ type: 'answer', action, correct: spot.correct, index })
  }
  const next = () => {
    if (phase === 'sheet' && performance.now() - sheetOpenedAt.current < DRILL.nextGuardMs) return
    send({ type: 'next', index, length })
  }

  useEffect(() => {
    if (phase === 'deciding') shownAt.current = performance.now()
    if (phase === 'sheet') sheetOpenedAt.current = performance.now()
    if (phase === 'right') {
      const timer = setTimeout(() => send({ type: 'next', index, length }), DRILL.rightMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'reveal') {
      const timer = setTimeout(() => send({ type: 'sheet' }), DRILL.revealMs)
      return () => clearTimeout(timer)
    }
  }, [phase, index, length])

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

  const over = phase === 'over'
  const finish = useEffectEvent(() => 
    onEnd({ answers: answers.map((chosen, i) => ({ spot: spots[i] as Spot, chosen })), before: before.current }),
  )
  useEffect(() => {
    if (over) finish()
  }, [over])
  if (over) return null

  const chart = charts.byId(spot.chartId)
  const sheet = phase === 'sheet'
  const { event, rest } = situation(spot)
  const close = (e: MouseEvent) => {
    e.stopPropagation()
    send({ type: 'end' })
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
            <span className="font-semibold text-ink">{index + 1}</span> of {length}
          </p>
          <button type="button" aria-label="End session" onClick={close} className="grid size-11 place-items-center text-muted">
            <svg viewBox="0 0 18 18" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M4 4l10 10M14 4L4 14" />
            </svg>
          </button>
        </div>
        <div className="mx-4 h-0.5 bg-raised">
          <div className="h-full bg-muted" style={{ width: `${(answers.length / length) * 100}%` }} />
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
              nextLabel={index + 1 === length ? 'Finish' : 'Next'}
              onNext={next}
            />
          </>
        )}
      </div>
    </main>
  )
}
