'use client'

import { use, useEffect, useEffectEvent, useReducer, useRef, useState, type MouseEvent } from 'react'
import { browser } from 'react-dom'
import { charts, profiles } from '@/charts'
import { SIMPLIFIED, useActiveCharts, type ActiveCharts } from '@/client/chartSets'
import { lastMode, newId, progress } from '@/client/useProgress'
import { DRILL, HANDS } from '@/config'
import { creditFor, gradeFor, type Action, type ChartSet, type Grade } from '@/engine/charts'
import { difficultyOf, NEW_RATING, rate, type Rating } from '@/engine/elo'
import { explain, seatLine, situation } from '@/engine/explain'
import { createDealer } from '@/engine/hands'
import { EMPTY_MEMORY } from '@/engine/memory'
import { createPicker, replayOf, type SpotSource } from '@/engine/picker'
import { createRng } from '@/engine/rng'
import type { Spot } from '@/engine/spots'
import { MODES, type Mode } from '@/sync'
import { ActionBar } from './ActionBar'
import { HeroCards } from './Cards'
import { Feedback, NAME } from './Feedback'
import { Review, type Answer } from './Review'
import { SpotStrip, Table } from './Table'
import { quietButton } from './ui'

/** `?seed=` makes a session repeatable, for tests. It also leaves history out of the choice of questions. */
const query = (name: string) => new URLSearchParams(window.location.search).get(name)
const fixedSeed = () => query('seed')

/** `?mode=` wins over the mode used last. */
const startingMode = (): Mode => MODES.find((m) => m === query('mode')) ?? lastMode()

function newSeed(): number {
  const seed = fixedSeed()
  return seed ? Number(seed) : (crypto.getRandomValues(new Uint32Array(1))[0] as number)
}

interface Round {
  charts: ActiveCharts
  key: string
  mode: Mode
  sessionId: string
  startedAt: string
  source: SpotSource
  isReplay: boolean
  /** One id per full hand, so its decisions can be found together. */
  handIds: string[]
}

interface Result {
  answers: Answer[]
  /** The rating just before the first answer, for the change shown in the review. */
  before: Rating | undefined
}

function newSource(seed: number, mode: Mode, set: ChartSet): SpotSource {
  const rng = createRng(seed)
  const length = fixedSeed() ? DRILL.sessionLength : progress().snapshot().settings.sessionLength
  if (mode === 'hands') return createDealer(charts, profiles, rng, length, HANDS)
  const { memory = EMPTY_MEMORY, ratings } = progress().snapshot()
  const start = fixedSeed() ? { memory: EMPTY_MEMORY, rating: NEW_RATING } : { memory, rating: ratings?.spots ?? NEW_RATING }
  return createPicker(set, rng, { length, ...start }, DRILL)
}

function newRound(seed: number, mode: Mode, charts: ActiveCharts): Round {
  return {
    charts,
    key: newId(),
    mode,
    sessionId: newId(),
    startedAt: new Date().toISOString(),
    source: newSource(seed, mode, charts.set),
    isReplay: false,
    handIds: [],
  }
}

/** Waits for the charts, then trains. Deals random questions, so it only renders in the browser. */
export function Trainer({ onLeave }: { onLeave: () => void }) {
  use(browser('Questions are random, so the server has nothing to render.'))
  const [mode] = useState(startingMode)
  const active = useActiveCharts()
  // Full hands always use the simplified charts.
  const [held, hold] = useState(mode === 'hands' ? SIMPLIFIED : active)
  // Keeps the charts it started with, so a settings change on another device cannot interrupt a session.
  if (!held && active) hold(active)
  const ready = held ?? active
  if (ready) return <Sessions mode={mode} active={ready} onLeave={onLeave} />
  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col px-4 pt-[calc(28px+env(safe-area-inset-top))] pb-[calc(12px+env(safe-area-inset-bottom))]">
      <h1 className="text-[22px] font-[650] tracking-[-0.01em]">Getting your solver set</h1>
      <p className="mt-2 text-muted">It downloads once, then works without a connection. This needs you to be online.</p>
      <button type="button" className={`${quietButton} mt-auto`} onClick={onLeave}>
        Back
      </button>
    </main>
  )
}

/** Runs a session, its review, and any replays. */
function Sessions({ mode, active, onLeave }: { mode: Mode; active: ActiveCharts; onLeave: () => void }) {
  const [seed, setSeed] = useState(newSeed)
  const [round, setRound] = useState(() => newRound(seed, mode, active))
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
          if (!round.isReplay) progress().saveSession({ id: round.sessionId, mode: round.mode, startedAt: round.startedAt, endedAt: new Date().toISOString() })
          void progress().flush()
          // How much dealing it took, and how often a hand was dropped for want of a chart.
          if ('counts' in round.source) console.info('Full hands dealt', round.source.counts)
          setResult(given)
        }}
      />
    )
  }

  const { answers, before } = result
  const { isReplay } = round
  const { set } = round.charts
  const after = before && answers.reduce((r, a) => rate(r, { ...grade(set, a), isReplay }), before)
  return (
    <Review
      set={set}
      answers={answers}
      isReplay={isReplay}
      rating={before && after && !isReplay ? { from: before.elo, to: after.elo } : undefined}
      onReplay={(spots) => start({ ...round, key: newId(), source: replayOf(spots), isReplay: true })}
      onTrain={() => {
        setSeed(seed + 1)
        start(newRound(seed + 1, mode, active))
      }}
      onLeave={onLeave}
    />
  )
}

const grade = (set: ChartSet, { spot, chosen }: Answer) => ({
  credit: creditFor(set.byId(spot.chartId), spot.hand, chosen),
  difficulty: difficultyOf(spot.node, distanceOf(spot)),
})
const distanceOf = (spot: Spot) => (Number.isFinite(spot.distance) ? spot.distance : null)

function record({ sessionId, isReplay, mode, handIds, charts }: Round, answer: Answer, responseMs: number): void {
  const { spot, chosen } = answer
  const { villain } = spot.lineup
  progress().saveDecision({
    id: newId(),
    sessionId,
    handId: spot.part ? (handIds[spot.part.hand] ??= newId()) : null,
    createdAt: new Date().toISOString(),
    mode,
    chartSet: charts.key,
    chartId: spot.chartId,
    handClass: spot.hand,
    heroPosition: spot.lineup.hero,
    villainPosition: villain ?? null,
    villainProfile: villain ? (spot.profiles?.[villain] ?? 'regular') : null,
    chosenAction: chosen,
    correctAction: spot.correct,
    ...grade(charts.set, answer),
    distance: distanceOf(spot),
    responseMs: Math.round(responseMs),
    isReplay,
  })
}

/**
 * deciding -> right -> (next question, or sheet if tapped)
 * deciding -> reveal -> sheet -> next question
 *
 * Full hands add `watching`, where the opponents act before a decision, and `result`, where a hand
 * that did not end in a fold plays out and says how it finished.
 */
type Phase = 'watching' | 'deciding' | 'right' | 'reveal' | 'sheet' | 'result' | 'over'
interface State {
  phase: Phase
  answers: Action[]
  /** Which table state is showing while `watching` or in the `result`. */
  frame: number
}
type Event =
  | { type: 'answer'; action: Action; grade: Grade; index: number }
  | { type: 'sheet' }
  | { type: 'next'; index: number; to: Phase }
  | { type: 'frame' }
  | { type: 'play' }
  | { type: 'end' }

function reduce(state: State, event: Event): State {
  const { phase, answers } = state
  switch (event.type) {
    case 'answer':
      if (phase !== 'deciding' || event.index !== answers.length) return state
      return { ...state, phase: event.grade === 'mistake' ? 'reveal' : 'right', answers: [...answers, event.action] }
    case 'sheet':
      return phase === 'right' || phase === 'reveal' ? { ...state, phase: 'sheet' } : state
    case 'next':
      // The index check drops a second "next" for the same question, such as a key press and its click.
      if ((phase !== 'right' && phase !== 'sheet' && phase !== 'result') || event.index !== answers.length - 1) return state
      if (phase === event.to) return state
      return { ...state, phase: event.to, frame: 0 }
    case 'frame':
      return { ...state, frame: state.frame + 1 }
    case 'play':
      return phase === 'watching' ? { ...state, phase: 'deciding' } : state
    case 'end':
      return { ...state, phase: 'over' }
  }
}

/** Opponents act first when there is something to watch. */
const phaseFor = (spot: Spot | undefined): Phase => (spot?.part?.leadIn.length ? 'watching' : 'deciding')

function Drill({ round, onEnd }: { round: Round; onEnd: (result: Result) => void }) {
  const { spots, length } = round.source
  const [{ phase, answers, frame }, send] = useReducer(reduce, { phase: phaseFor(spots[0]), answers: [], frame: 0 })
  const sheetOpenedAt = useRef(0)
  const shownAt = useRef(0)
  /** Stops two taps in one frame from saving the same answer twice. */
  const answered = useRef(0)
  const before = useRef<Rating>(undefined)

  const unanswered = phase === 'deciding' || phase === 'watching'
  const index = unanswered ? answers.length : answers.length - 1
  const spot = spots[index] as Spot
  const chosen = answers[index]
  const { set } = round.charts
  /** A fold needs no ending. Anything else shows how the hand finished. */
  const ending = spot?.correct === 'fold' ? undefined : spot?.part?.ending
  const afterThis: Phase = index + 1 === length ? 'over' : phaseFor(spots[index + 1])
  const to: Phase = ending && phase !== 'result' ? 'result' : afterThis
  const frames = phase === 'watching' ? spot.part?.leadIn : phase === 'result' ? ending?.frames : undefined
  const lastFrame = !frames || frame >= frames.length - 1

  const answer = (action: Action) => {
    if (phase !== 'deciding' || answered.current > index) return
    answered.current = index + 1
    if (index === 0) {
      before.current = progress().snapshot().ratings?.[round.mode]
      if (!round.isReplay) progress().saveSession({ id: round.sessionId, mode: round.mode, startedAt: round.startedAt, endedAt: null })
    }
    const given = { spot, chosen: action }
    record(round, given, performance.now() - shownAt.current)
    const { credit } = grade(set, given)
    round.source.answer(credit)
    send({ type: 'answer', action, grade: gradeFor(credit), index })
  }
  const next = () => {
    if (phase === 'sheet' && performance.now() - sheetOpenedAt.current < DRILL.nextGuardMs) return
    send({ type: 'next', index, to })
  }

  useEffect(() => {
    if (phase === 'deciding') shownAt.current = performance.now()
    if (phase === 'sheet') sheetOpenedAt.current = performance.now()
    if (phase === 'right') {
      const timer = setTimeout(() => send({ type: 'next', index, to }), DRILL.rightMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'reveal') {
      const timer = setTimeout(() => send({ type: 'sheet' }), DRILL.revealMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'watching' || phase === 'result') {
      const done = phase === 'watching' ? ({ type: 'play' } as const) : ({ type: 'next', index, to } as const)
      const wait = lastFrame && phase === 'result' ? HANDS.resultMs : HANDS.moveMs
      const timer = setTimeout(() => send(lastFrame ? done : { type: 'frame' }), wait)
      return () => clearTimeout(timer)
    }
  }, [phase, index, to, frame, lastFrame])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') {
        if (phase === 'deciding' || phase === 'reveal') return
        e.preventDefault()
        if (phase === 'watching') send({ type: 'play' })
        else next()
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

  const chart = set.byId(spot.chartId)
  const graded = chosen && gradeFor(creditFor(chart, spot.hand, chosen))
  const sheet = phase === 'sheet'
  const { event, rest } = situation(spot)
  const table = frames?.[Math.min(frame, frames.length - 1)] ?? spot.table
  const { profiles: seated } = spot
  const tap = () => {
    if (phase === 'right') send({ type: 'sheet' })
    if (phase === 'watching') send({ type: 'play' })
    if (phase === 'result') next()
  }
  const close = (e: MouseEvent) => {
    e.stopPropagation()
    send({ type: 'end' })
  }

  return (
    // A tap anywhere stops the clock on a right answer and opens the explanation. It also skips ahead in a full hand.
    <main
      onClick={tap}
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
          <Table table={table} hero={spot.lineup.hero} profileOf={(p) => seated?.[p] ?? 'regular'} />
          <HeroCards key={spot.part ? `hand ${spot.part.hand}` : index} cards={spot.cards} />
          <p aria-live="polite" className="grid min-h-13 shrink-0 place-items-center px-4 text-center text-[15px] leading-[1.35] text-pretty text-muted">
            {phase === 'right' ? (
              graded === 'acceptable' ? (
                <span><b className="font-semibold text-ink">Acceptable.</b> {NAME[spot.correct]} is more common here.</span>
              ) : (
                <span><b className="font-semibold text-ink">Right.</b> {explain(chart, spot).verdict}</span>
              )
            ) : phase === 'result' ? (
              <b className="font-semibold text-ink">{lastFrame && ending?.text}</b>
            ) : phase === 'watching' ? (
              <span>{seatLine(spot.lineup.hero)}</span>
            ) : (
              <span><b className="font-semibold text-ink">{event}</b> {rest}</span>
            )}
          </p>
          <ActionBar legal={frames ? [] : spot.legal} lit={unanswered ? undefined : graded === 'mistake' ? spot.correct : chosen} tick={graded !== 'acceptable'} onChoose={answer} />
        </div>
        {sheet && chosen && (
          <>
            <SpotStrip table={spot.table} hero={spot.lineup.hero} />
            <Feedback
              spot={spot}
              chart={chart}
              chosen={chosen}
              nextLabel={spot.part && (ending || !spot.part.ending) ? 'Continue the hand' : index + 1 === length ? 'Finish' : spot.part ? 'Next hand' : 'Next'}
              onNext={next}
            />
          </>
        )}
      </div>
    </main>
  )
}
