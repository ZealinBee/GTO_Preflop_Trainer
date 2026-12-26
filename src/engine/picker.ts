import { categoryOf, type HandClass } from './cards'
import { actionFor, type Action, type Chart, type ChartSet } from './charts'
import { borderlineDistance } from './distance'
import { difficultyOf, rate, type Rating } from './elo'
import { questionId, remember, skillId, weakness, type Memory } from './memory'
import type { Rng } from './rng'
import { createSpot, lineupsFor, possibleHands, type Lineup, type Spot } from './spots'

export interface PickerConfig {
  distanceMix: { near: number; middle: number; far: number }
  maxFoldShare: number
  weakShare: number
  weakestSkills: number
  eloWindow: number
  eloPreference: number
  returnAfter: { min: number; max: number }
  maxCarriedShare: number
}

/** Hands out the questions of a session one at a time. */
export interface SpotSource {
  readonly length: number
  /** Every question so far. The last one is waiting for an answer. */
  readonly spots: readonly Spot[]
  /** Records the answer to the last question and prepares the next. */
  answer(credit: number): void
}

type Band = keyof PickerConfig['distanceMix']

interface Question {
  id: string
  chart: Chart
  hand: HandClass
  /** The seatings where hero can hold this hand. */
  lineups: Lineup[]
  band: Band
  difficulty: number
  skill: string
  correct: Action
}

const built = new WeakMap<ChartSet, Question[]>()

/** Every chart and hand that can come up. Worked out once per chart set. */
function questionsFor(set: ChartSet): Question[] {
  const known = built.get(set)
  if (known) return known
  const questions = set.charts.flatMap((chart) => {
    const byHand = new Map<HandClass, Lineup[]>()
    for (const lineup of lineupsFor(chart)) {
      for (const hand of possibleHands(set, chart.node, lineup)) {
        const lineups = byHand.get(hand)
        if (lineups) lineups.push(lineup)
        else byHand.set(hand, [lineup])
      }
    }
    return [...byHand].map(([hand, lineups]): Question => {
      const distance = borderlineDistance(chart, hand)
      return {
        id: questionId(chart.id, hand),
        chart,
        hand,
        lineups,
        band: distance <= 1 ? 'near' : distance === 2 ? 'middle' : 'far',
        difficulty: difficultyOf(chart.node, Number.isFinite(distance) ? distance : null),
        skill: skillId(chart.id, categoryOf(hand)),
        correct: actionFor(chart, hand),
      }
    })
  })
  built.set(set, questions)
  return questions
}

function weighted<T>(rng: Rng, items: readonly T[], weight: (item: T) => number): T {
  let roll = rng.next() * items.reduce((sum, item) => sum + weight(item), 0)
  for (const item of items) {
    roll -= weight(item)
    if (roll < 0) return item
  }
  return rng.pick(items)
}

const unique = <T>(items: Iterable<T>): T[] => [...new Set(items)]

export interface PickerStart {
  length: number
  memory: Memory
  rating: Rating
}

export function createPicker(set: ChartSet, rng: Rng, start: PickerStart, config: PickerConfig): SpotSource {
  const questions = questionsFor(set)
  const byId = new Map(questions.map((q) => [q.id, q]))
  const { length } = start
  const maxFolds = Math.floor(length * config.maxFoldShare)

  let { memory, rating } = start
  let folds = 0
  const spots: Spot[] = []
  const asked: Question[] = []
  /** Hands missed in earlier sessions, longest waiting first. */
  const carried = Object.keys(memory.misses)
    .filter((id) => byId.has(id))
    .slice(0, Math.floor(length * config.maxCarriedShare))
  /** Hands missed in this session, and the question number they come back at. */
  const returning = new Map<string, number>()

  const isNew = (q: Question) => q.id !== asked.at(-1)?.id
  const allowed = (q: Question) => isNew(q) && (q.correct !== 'fold' || folds < maxFolds)

  function missedBefore(): Question | undefined {
    for (const [id, due] of returning) {
      const q = byId.get(id)
      if (q && due <= asked.length && allowed(q)) return q
    }
    // Spreads the older ones over what is left of the session.
    const ready = carried.map((id) => byId.get(id)).filter((q) => q !== undefined).filter(allowed)
    return rng.next() < carried.length / (length - asked.length) ? ready[0] : undefined
  }

  function fresh(): Question {
    const used = new Set(asked.map((q) => q.id))
    // A small solver set can run out of questions, so the rules give way one at a time.
    const rules = [(q: Question) => allowed(q) && !used.has(q.id), allowed, isNew, () => true]
    let pool: Question[] = []
    for (const rule of rules) {
      pool = questions.filter(rule)
      if (pool.length > 0) break
    }

    const fromWeakest = rng.next() < config.weakShare
    if (fromWeakest) {
      const ranked = unique(pool.map((q) => q.skill))
        .map((skill) => ({ skill, weak: weakness(memory.skills[skill]), tie: rng.next() }))
        .sort((a, b) => b.weak - a.weak || a.tie - b.tie)
        .slice(0, config.weakestSkills)
      const chosen = new Set(ranked.map((r) => r.skill))
      pool = pool.filter((q) => chosen.has(q.skill))
    }

    const band = weighted(rng, unique(pool.map((q) => q.band)), (b) => config.distanceMix[b])
    pool = pool.filter((q) => q.band === band)

    // Chooses the chart or skill before the hand, so wide charts do not crowd out narrow ones.
    const groupOf = (q: Question) => (fromWeakest ? q.skill : q.chart.id)
    const suits = (q: Question) => Math.abs(q.difficulty - rating.elo) <= config.eloWindow
    const matching = new Set(pool.filter(suits).map(groupOf))
    const group = weighted(rng, unique(pool.map(groupOf)), (g) => (matching.has(g) ? config.eloPreference : 1))
    return weighted(rng, pool.filter((q) => groupOf(q) === group), (q) => (suits(q) ? config.eloPreference : 1))
  }

  function ask(): void {
    const q = missedBefore() ?? fresh()
    returning.delete(q.id)
    const at = carried.indexOf(q.id)
    if (at >= 0) carried.splice(at, 1)
    if (q.correct === 'fold') folds++
    asked.push(q)
    spots.push(createSpot(set, rng, { chartId: q.chart.id, lineup: rng.pick(q.lineups), hand: q.hand }))
  }

  ask()
  return {
    length,
    spots,
    answer(credit) {
      const q = asked.at(-1)
      if (!q) return
      rating = rate(rating, { difficulty: q.difficulty, credit, isReplay: false })
      memory = remember(memory, { chartId: q.chart.id, handClass: q.hand, credit, isReplay: false })
      if (memory.misses[q.id] === 0) {
        const { min, max } = config.returnAfter
        // `asked.length` is the number of the next question, so this leaves `min` to `max` in between.
        returning.set(q.id, asked.length + min + rng.int(max - min + 1))
      }
      if (asked.length < length) ask()
    },
  }
}

/** The same questions again, for replaying mistakes. Decisions from a full hand come back on their own. */
export function replayOf(mistakes: readonly Spot[]): SpotSource {
  const spots = mistakes.map((spot): Spot => ({ ...spot, part: undefined }))
  const shown = spots.slice(0, 1)
  return {
    length: spots.length,
    spots: shown,
    answer() {
      const next = spots[shown.length]
      if (next) shown.push(next)
    },
  }
}
