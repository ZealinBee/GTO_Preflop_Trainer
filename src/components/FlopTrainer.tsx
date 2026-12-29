'use client'

import { useEffect, useEffectEvent, useReducer, useRef, useState } from 'react'
import { useFlops } from '@/client/flops'
import { fixedSeed, newSeed, sessionLength } from '@/client/session'
import { newId, progress } from '@/client/useProgress'
import { DRILL, FLOPS } from '@/config'
import { gradeFor, type Grade } from '@/engine/charts'
import { NEW_RATING, rate, type Rating } from '@/engine/elo'
import { flopCredit, heroOf, HOW_OFTEN, type FlopChoice, type FlopSet, type FlopSpot } from '@/engine/flop'
import { CHOICE_NAMES, didText, FLOP_NODE_TITLES, flopHeading, flopLegal, flopName, flopSituation, flopVerdict, limitText } from '@/engine/flop-explain'
import { createFlopPicker, replayFlops, type FlopSource } from '@/engine/flop-picker'
import { EMPTY_MEMORY } from '@/engine/memory'
import { createRng } from '@/engine/rng'
import { ActionBar, AnswerButton, AnswerRow } from './ActionBar'
import { Board, HeroCards } from './Cards'
import { DrillHeader } from './DrillHeader'
import { FlopFeedback } from './FlopFeedback'
import { FlopStrip, FlopTable } from './FlopTable'
import { Review } from './Review'
import { quietButton } from './ui'

interface Answer {
  spot: FlopSpot
  chosen: FlopChoice
}
interface Round {
  key: string
  sessionId: string
  startedAt: string
  source: FlopSource
  isReplay: boolean
}
interface Result {
  answers: Answer[]
  before: Rating | undefined
}

function newRound(set: FlopSet, seed: number): Round {
  const { flopMemory = EMPTY_MEMORY, ratings } = progress().snapshot()
  const start = fixedSeed() ? { memory: EMPTY_MEMORY, rating: NEW_RATING } : { memory: flopMemory, rating: ratings?.flops ?? NEW_RATING }
  const source = createFlopPicker(set, createRng(seed), { length: sessionLength(), ...start }, { ...DRILL, ...FLOPS })
  return { key: newId(), sessionId: newId(), startedAt: new Date().toISOString(), source, isReplay: false }
}

const saveSession = ({ sessionId, startedAt }: Round, endedAt: string | null) =>
  progress().saveSession({ id: sessionId, mode: 'flops', startedAt, endedAt })

/** The same drill as for the charts, on solved flops. */
export function FlopTrainer({ onLeave }: { onLeave: () => void }) {
  const set = useFlops()
  if (set) return <Sessions set={set} onLeave={onLeave} />
  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col px-4 pt-[calc(28px+env(safe-area-inset-top))] pb-[calc(12px+env(safe-area-inset-bottom))]">
      <h1 className="text-[22px] font-[650] tracking-[-0.01em]">Getting the flops</h1>
      <p className="mt-2 text-muted">They download once, then work without a connection. This needs you to be online.</p>
      <button type="button" className={`${quietButton} mt-auto`} onClick={onLeave}>
        Back
      </button>
    </main>
  )
}

function Sessions({ set, onLeave }: { set: FlopSet; onLeave: () => void }) {
  const [seed, setSeed] = useState(newSeed)
  const [round, setRound] = useState(() => newRound(set, seed))
  const [result, setResult] = useState<Result>()

  const start = (next: Round) => {
    setRound(next)
    setResult(undefined)
  }

  if (!result) {
    return (
      <Drill
        key={round.key}
        set={set}
        round={round}
        onEnd={(given) => {
          if (given.answers.length === 0) return onLeave()
          if (!round.isReplay) saveSession(round, new Date().toISOString())
          void progress().flush()
          setResult(given)
        }}
      />
    )
  }

  const { answers, before } = result
  const { isReplay } = round
  const graded = answers.map((a) => ({ ...a, credit: flopCredit(a.spot, a.chosen) }))
  const mistakes = graded.filter((a) => gradeFor(a.credit) === 'mistake')
  const after = before && graded.reduce((r, a) => rate(r, { difficulty: a.spot.difficulty, credit: a.credit, isReplay }), before)
  return (
    <Review
      total={answers.length}
      near={{ count: graded.filter((a) => gradeFor(a.credit) === 'acceptable').length, word: 'close' }}
      mistakes={mistakes.map(({ spot, chosen, credit }) => ({
        cards: spot.cards ?? spot.board,
        title: `${FLOP_NODE_TITLES[spot.node]}, ${flopName(spot.flop.id)}`,
        note: `${didText(chosen)}. ${flopHeading(spot, chosen, credit)}.`,
        open: (back) => (
          <>
            <FlopStrip spot={spot} always />
            <FlopFeedback set={set} spot={spot} chosen={chosen} nextLabel="Back to the review" onNext={back} />
          </>
        ),
      }))}
      isReplay={isReplay}
      rating={before && after && !isReplay ? { from: before.elo, to: after.elo } : undefined}
      onReplay={() => start({ ...round, key: newId(), source: replayFlops(mistakes.map((m) => m.spot)), isReplay: true })}
      onTrain={() => {
        setSeed(seed + 1)
        start(newRound(set, seed + 1))
      }}
      onLeave={onLeave}
    />
  )
}

function record({ sessionId, isReplay }: Round, set: FlopSet, { spot, chosen }: Answer, responseMs: number): void {
  const hero = heroOf(spot.node)
  progress().saveDecision({
    id: newId(),
    sessionId,
    handId: null,
    createdAt: new Date().toISOString(),
    mode: 'flops',
    chartSet: set.version,
    chartId: spot.chartId,
    handClass: spot.hand,
    heroPosition: hero,
    villainPosition: hero === 'BB' ? 'BTN' : 'BB',
    villainProfile: 'regular',
    chosenAction: chosen,
    correctAction: spot.correct,
    credit: flopCredit(spot, chosen),
    distance: null,
    difficulty: spot.difficulty,
    responseMs: Math.round(responseMs),
    isReplay,
  })
}

/** deciding -> right -> (next, or the sheet if tapped), or deciding -> reveal -> sheet -> next. */
type Phase = 'deciding' | 'right' | 'reveal' | 'sheet' | 'over'
interface State {
  phase: Phase
  answers: FlopChoice[]
}
type Event =
  | { type: 'answer'; chosen: FlopChoice; grade: Grade; index: number }
  | { type: 'sheet' }
  | { type: 'next'; index: number; last: boolean }
  | { type: 'end' }

function reduce(state: State, event: Event): State {
  const { phase, answers } = state
  switch (event.type) {
    case 'answer':
      if (phase !== 'deciding' || event.index !== answers.length) return state
      return { phase: event.grade === 'mistake' ? 'reveal' : 'right', answers: [...answers, event.chosen] }
    case 'sheet':
      return phase === 'right' || phase === 'reveal' ? { ...state, phase: 'sheet' } : state
    case 'next':
      // The index check drops a second "next" for the same question, such as a key press and its click.
      if ((phase !== 'right' && phase !== 'sheet') || event.index !== answers.length - 1) return state
      return { ...state, phase: event.last ? 'over' : 'deciding' }
    case 'end':
      return { ...state, phase: 'over' }
  }
}

function Drill({ set, round, onEnd }: { set: FlopSet; round: Round; onEnd: (result: Result) => void }) {
  const { spots, length } = round.source
  const [{ phase, answers }, send] = useReducer(reduce, { phase: 'deciding', answers: [] })
  const shownAt = useRef(0)
  const sheetAt = useRef(0)
  /** Stops two taps in one frame from saving the same answer twice. */
  const answered = useRef(0)
  const before = useRef<Rating>(undefined)

  const deciding = phase === 'deciding'
  const index = deciding ? answers.length : answers.length - 1
  const spot = spots[index] as FlopSpot
  const chosen = answers[index]
  const last = index + 1 === length

  const answer = (choice: FlopChoice) => {
    if (!deciding || answered.current > index) return
    answered.current = index + 1
    if (index === 0) {
      before.current = progress().snapshot().ratings?.flops
      if (!round.isReplay) saveSession(round, null)
    }
    record(round, set, { spot, chosen: choice }, performance.now() - shownAt.current)
    const credit = flopCredit(spot, choice)
    round.source.answer(credit)
    send({ type: 'answer', chosen: choice, grade: gradeFor(credit), index })
  }
  const next = () => {
    if (phase === 'sheet' && performance.now() - sheetAt.current < DRILL.nextGuardMs) return
    send({ type: 'next', index, last })
  }

  useEffect(() => {
    if (phase === 'deciding') shownAt.current = performance.now()
    if (phase === 'sheet') sheetAt.current = performance.now()
    if (phase === 'right') {
      const timer = setTimeout(() => send({ type: 'next', index, last }), FLOPS.rightMs)
      return () => clearTimeout(timer)
    }
    if (phase === 'reveal') {
      const timer = setTimeout(() => send({ type: 'sheet' }), DRILL.revealMs)
      return () => clearTimeout(timer)
    }
  }, [phase, index, last])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === ' ') {
        if (deciding || phase === 'reveal') return
        e.preventDefault()
        next()
      } else if (deciding) {
        const pressed = e.key.toLowerCase()
        const choice = spot.solved ? (['fold', 'call', 'raise'] as const).find((a) => a[0] === pressed) : HOW_OFTEN[Number(pressed) - 1]
        if (choice) answer(choice)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const over = phase === 'over'
  const finish = useEffectEvent(() =>
    onEnd({ answers: answers.map((c, i) => ({ spot: spots[i] as FlopSpot, chosen: c })), before: before.current }),
  )
  useEffect(() => {
    if (over) finish()
  }, [over])
  if (over) return null

  const sheet = phase === 'sheet'
  const grade = chosen && gradeFor(flopCredit(spot, chosen))
  const { event, rest } = flopSituation(spot.node)
  const lit = !chosen ? undefined : grade === 'mistake' ? spot.correct : chosen
  const line =
    phase === 'right' ? (
      <span>
        <b className="font-semibold text-ink">{grade === 'best' ? 'Right.' : 'Close.'}</b>{' '}
        {grade === 'best' ? flopVerdict(spot, chosen!) : `${CHOICE_NAMES[spot.correct]} is a little better here.`}
      </span>
    ) : spot.solved ? (
      <span>
        <b className="font-semibold text-ink">{event}</b> {rest}
      </span>
    ) : (
      'Think of every hand the button could have.'
    )

  return (
    // A tap anywhere stops the clock on a right answer and opens the explanation.
    <main
      onClick={() => phase === 'right' && send({ type: 'sheet' })}
      className="mx-auto flex h-dvh max-w-[480px] flex-col overflow-hidden pt-[env(safe-area-inset-top)] wide:max-w-[940px]"
    >
      <DrillHeader at={index + 1} answered={answers.length} length={length} className={sheet ? 'tiny:narrow:hidden' : ''} onClose={() => send({ type: 'end' })} />
      <div className="flex min-h-0 flex-1 flex-col wide:grid wide:max-h-[860px] wide:grid-cols-[430px_1fr] wide:gap-8">
        <div className={`flex min-h-0 flex-1 flex-col ${sheet ? 'narrow:hidden' : ''}`}>
          {spot.cards ? (
            <>
              <FlopTable key={`table ${index}`} spot={spot} />
              <HeroCards key={index} cards={spot.cards} />
            </>
          ) : (
            <div key={`often ${index}`} className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5" data-testid="often">
              <Board cards={spot.board} large />
              <div className="px-6 text-center">
                <h1 className="mb-1 text-[20px] leading-tight font-[650]">{event}</h1>
                <p className="text-[15px] leading-[1.4] text-balance text-muted">{rest}</p>
              </div>
            </div>
          )}
          <p aria-live="polite" className="grid min-h-13 shrink-0 place-items-center px-4 text-center text-[15px] leading-[1.35] text-pretty text-muted">
            {line}
          </p>
          {spot.node === 'how_often' ? (
            <AnswerRow>
              {HOW_OFTEN.map((c, i) => (
                <AnswerButton
                  key={c}
                  id={c}
                  name={CHOICE_NAMES[c]}
                  detail={limitText(c)}
                  shortcut={String(i + 1)}
                  state={!lit ? 'open' : lit === c ? 'lit' : 'past'}
                  tick={grade !== 'acceptable'}
                  onClick={() => answer(c)}
                />
              ))}
            </AnswerRow>
          ) : (
            <ActionBar
              legal={flopLegal(spot.node)}
              lit={lit as 'fold' | 'call' | 'raise' | undefined}
              tick={grade !== 'acceptable'}
              onChoose={(a) => a !== 'check' && answer(a)}
            />
          )}
        </div>
        {sheet && chosen && (
          <>
            <FlopStrip spot={spot} />
            <FlopFeedback set={set} spot={spot} chosen={chosen} nextLabel={last ? 'Finish' : 'Next'} onNext={next} />
          </>
        )}
      </div>
    </main>
  )
}
