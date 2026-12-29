import { categoryOf, type HandCategory, type HandClass } from './cards'
import { gradeFor } from './charts'
import { splitFlopChartId, typeOf } from './flop'

/** How many recent answers count towards how weak a skill is. */
export const RECENT = 20
/** Right answers in a row that clear a missed hand. */
const CLEARED_AT = 2
export const isMistake = (credit: number): boolean => gradeFor(credit) === 'mistake'

/** What past answers say about where to train next. Plain data, so it can be stored and sent. */
export interface Memory {
  /** Credit for recent answers by skill, oldest first. A skill is a chart plus a hand category. */
  skills: Record<string, number[]>
  /** Hands that were missed and not yet cleared, longest waiting first, with right answers in a row so far. */
  misses: Record<string, number>
}

export const EMPTY_MEMORY: Memory = { skills: {}, misses: {} }

export interface PastAnswer {
  chartId: string
  handClass: HandClass
  credit: number
  isReplay: boolean
}

export const skillId = (chartId: string, category: HandCategory): string => `${chartId}|${category}`
export const questionId = (chartId: string, hand: HandClass): string => `${chartId}|${hand}`
export const splitId = (id: string): [chartId: string, rest: string] => {
  const at = id.lastIndexOf('|')
  return [id.slice(0, at), id.slice(at + 1)]
}

/** On flops, a skill is the kind of decision plus the type of hand, whatever the flop was. */
export function flopSkillId(chartId: string, hand: string): string {
  const { node, flop } = splitFlopChartId(chartId)
  return `${node}|${typeOf(hand, flop)}`
}

/** Adds one answer. Replays are ignored, because the right answer was on screen moments before. */
export const remember = (memory: Memory, answer: PastAnswer): Memory =>
  add(memory, answer, (chartId, hand) => skillId(chartId, categoryOf(hand)))
export const rememberFlop = (memory: Memory, answer: PastAnswer): Memory => add(memory, answer, flopSkillId)

function add(memory: Memory, { chartId, handClass, credit, isReplay }: PastAnswer, skillOf: (chartId: string, hand: string) => string): Memory {
  if (isReplay) return memory
  const skill = skillOf(chartId, handClass)
  const skills = { ...memory.skills, [skill]: [...(memory.skills[skill] ?? []), credit].slice(-RECENT) }

  const id = questionId(chartId, handClass)
  const misses = { ...memory.misses }
  const streak = misses[id]
  if (isMistake(credit)) {
    // Removed first, so it goes to the back of the line.
    delete misses[id]
    misses[id] = 0
  } else if (streak !== undefined) {
    if (streak + 1 >= CLEARED_AT) delete misses[id]
    else misses[id] = streak + 1
  }
  return { skills, misses }
}

/** 0 to 1. A skill never tried is 0.5, so new skills come up before ones that are going well. */
export function weakness(credits: readonly number[] = []): number {
  return 1 - (credits.reduce((sum, c) => sum + c, 0) + 2) / (credits.length + 4)
}

export interface WeakArea {
  chartId: string
  /** A hand category for charts, or a type of hand on flops. */
  category: string
  right: number
  total: number
}

/** The weakest skills that have been tried a few times and gone wrong at least once. */
export function weakestAreas(memory: Memory, count: number, minAnswers = 3): WeakArea[] {
  return Object.entries(memory.skills)
    .filter(([, credits]) => credits.length >= minAnswers && credits.some(isMistake))
    .sort(([, a], [, b]) => weakness(b) - weakness(a) || b.length - a.length)
    .slice(0, count)
    .map(([id, credits]) => {
      const [chartId, category] = splitId(id)
      return { chartId, category, right: credits.filter((c) => !isMistake(c)).length, total: credits.length }
    })
}
