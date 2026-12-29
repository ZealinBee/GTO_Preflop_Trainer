import { rate, type Rating } from './elo'
import {
  ANY_HAND, costsOf, FLOP_ACTIONS, createFlopSpot, flopChartId, gapOf, flopDifficulty, splitFlopChartId,
  type FlopNode, type FlopSet, type FlopSpot, type HandNode, type HandType, type SolvedHand,
} from './flop'
import { flopSkillId, questionId, rememberFlop, splitId, weakness, type Memory } from './memory'
import type { Rng } from './rng'

export interface FlopPickerConfig {
  rightWithin: number
  closeWithin: number
  mix: Record<FlopNode, number>
  foldShare: number
  minWeight: number
  settledPlay: number
  gapMix: { small: number; middle: number; large: number }
  smallGap: number
  middleGap: number
  weakShare: number
  weakestSkills: number
  eloWindow: number
  eloPreference: number
  returnAfter: { min: number; max: number }
  maxCarriedShare: number
}

export interface FlopSource {
  readonly length: number
  /** Every question so far. The last one is waiting for an answer. */
  readonly spots: readonly FlopSpot[]
  answer(credit: number): void
}

interface Question {
  id: string
  node: FlopNode
  flop: string
  hand: string
  type: HandType | typeof ANY_HAND
  skill: string
  /** Only folding is right. */
  fold: boolean
  gap: keyof FlopPickerConfig['gapMix']
  difficulty: number
}

/** What a question should be: which kind, and whether folding is the answer. */
interface Slot {
  node: FlopNode
  fold: boolean
}

const built = new WeakMap<FlopSet, Question[]>()

/** False when the solver often makes a choice that it also says costs something, which is only noise. */
function settled(h: SolvedHand, { settledPlay, rightWithin }: FlopPickerConfig): boolean {
  const costs = costsOf(h)
  return FLOP_ACTIONS.every((a) => h.play[a] < settledPlay || costs[a] <= rightWithin)
}

/** Every question worth asking. A hand where no choice is a mistake teaches nothing, so it is left out. */
export function flopQuestions(set: FlopSet, config: FlopPickerConfig): Question[] {
  const known = built.get(set)
  if (known) return known
  const questions = [...set.flops.values()].flatMap((flop) => {
    const ask = (node: FlopNode, hand: string, rest: Pick<Question, 'type' | 'fold' | 'gap' | 'difficulty'>): Question => {
      const chartId = flopChartId(node, flop.id)
      return { id: questionId(chartId, hand), node, flop: flop.id, hand, skill: flopSkillId(chartId, hand), ...rest }
    }
    const about = (node: HandNode) => {
      const most = Math.max(...flop.hands[node].map((h) => h.weight))
      return flop.hands[node]
        .filter((h) => h.weight >= most * config.minWeight && Math.max(...Object.values(costsOf(h))) > config.closeWithin && settled(h, config))
        .map((h) => {
          const gap = gapOf(h)
          return ask(node, h.hand, {
            type: h.type,
            fold: costsOf(h).fold === 0 && gap === Math.min(costsOf(h).call, costsOf(h).raise),
            gap: gap <= config.smallGap ? 'small' : gap <= config.middleGap ? 'middle' : 'large',
            difficulty: flopDifficulty(node, h),
          })
        })
    }
    return [
      ask('how_often', ANY_HAND, { type: ANY_HAND, fold: false, gap: 'middle', difficulty: flopDifficulty('how_often') }),
      ...about('facing_bet'),
      ...about('facing_raise'),
    ]
  })
  built.set(set, questions)
  return questions
}

function shuffle<T>(rng: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[items[i], items[j]] = [items[j]!, items[i]!]
  }
  return items
}

/** The whole session is planned first, so the mix is right even in a short one. */
function planOf(rng: Rng, length: number, { mix, foldShare }: FlopPickerConfig): Slot[] {
  const raises = Math.round(length * mix.facing_raise)
  const oftens = Math.round(length * mix.how_often)
  const nodes = shuffle(rng, Array.from({ length: length - oftens }, (_, i): FlopNode => (i < raises ? 'facing_raise' : 'facing_bet')))
  const folds = Math.round(nodes.length * foldShare)
  const hands = nodes.map((node, i): Slot => ({ node, fold: i < folds }))
  return shuffle(rng, [...hands, ...Array.from({ length: oftens }, (): Slot => ({ node: 'how_often', fold: false }))])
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

export function createFlopPicker(
  set: FlopSet,
  rng: Rng,
  start: { length: number; memory: Memory; rating: Rating },
  config: FlopPickerConfig,
): FlopSource {
  const questions = flopQuestions(set, config)
  const byId = new Map(questions.map((q) => [q.id, q]))
  const { length } = start
  const plan = planOf(rng, length, config)
  let { memory, rating } = start
  const spots: FlopSpot[] = []
  const asked: Question[] = []
  /** Missed in earlier sessions, longest waiting first. */
  const carried = Object.keys(memory.misses).filter((id) => byId.has(id)).slice(0, Math.floor(length * config.maxCarriedShare))
  /** Missed in this session, and the question number they come back at. */
  const returning = new Map<string, number>()

  /** A missed question takes a slot of its own kind, so it does not upset the mix. */
  const slotFor = (q: Question) => plan.findIndex((s) => s.node === q.node && s.fold === q.fold)
  const fits = (q: Question) => q.flop !== asked.at(-1)?.flop && slotFor(q) >= 0

  function missedBefore(): Question | undefined {
    for (const [id, due] of returning) {
      const q = byId.get(id)
      if (q && due <= asked.length && fits(q)) return q
    }
    const ready = carried.map((id) => byId.get(id)!).filter(fits)
    return rng.next() < carried.length / (length - asked.length) ? ready[0] : undefined
  }

  function fresh({ node, fold }: Slot): Question {
    const used = new Set(asked.map((q) => q.id))
    const times = new Map<string, number>()
    for (const q of asked) times.set(q.flop, (times.get(q.flop) ?? 0) + 1)
    const last = asked.at(-1)?.flop
    const open = questions.filter((q) => q.flop !== last && !used.has(q.id))
    // A long session could use up the rarest kind of question, so the plan gives way before the session does.
    const rules = [(q: Question) => q.node === node && q.fold === fold, (q: Question) => q.node === node, () => true]
    let pool: Question[] = []
    for (const rule of rules) {
      pool = open.filter(rule)
      if (pool.length > 0) break
    }
    const byWeakness = rng.next() < config.weakShare
    if (byWeakness) {
      const ranked = unique(pool.map((q) => q.skill))
        .map((skill) => ({ skill, weak: weakness(memory.skills[skill]), tie: rng.next() }))
        .sort((a, b) => b.weak - a.weak || a.tie - b.tie)
        .slice(0, config.weakestSkills)
      const chosen = new Set(ranked.map((r) => r.skill))
      pool = pool.filter((q) => chosen.has(q.skill))
    }
    const gap = weighted(rng, unique(pool.map((q) => q.gap)), (g) => config.gapMix[g])
    pool = pool.filter((q) => q.gap === gap)
    // The type before the flop before the hand, so common kinds of hand do not crowd out the rest.
    const type = rng.pick(unique(pool.map((q) => q.type)))
    pool = pool.filter((q) => q.type === type)
    // Flops seen least in this session come first.
    const least = Math.min(...pool.map((q) => times.get(q.flop) ?? 0))
    const flop = rng.pick(unique(pool.filter((q) => (times.get(q.flop) ?? 0) === least).map((q) => q.flop)))
    pool = pool.filter((q) => q.flop === flop)
    return weighted(rng, pool, (q) => (Math.abs(q.difficulty - rating.elo) <= config.eloWindow ? config.eloPreference : 1))
  }

  function ask(): void {
    const missed = missedBefore()
    const q = missed ?? fresh(plan[0]!)
    plan.splice(missed ? slotFor(q) : 0, 1)
    returning.delete(q.id)
    const at = carried.indexOf(q.id)
    if (at >= 0) carried.splice(at, 1)
    asked.push(q)
    const { node, flop } = splitFlopChartId(splitId(q.id)[0])
    spots.push(createFlopSpot(set, rng, node, flop, q.hand))
  }

  ask()
  return {
    length,
    spots,
    answer(credit) {
      const q = asked.at(-1)
      if (!q) return
      rating = rate(rating, { difficulty: q.difficulty, credit, isReplay: false })
      memory = rememberFlop(memory, { chartId: splitId(q.id)[0], handClass: q.hand, credit, isReplay: false })
      if (memory.misses[q.id] === 0) {
        const { min, max } = config.returnAfter
        returning.set(q.id, asked.length + min + rng.int(max - min + 1))
      }
      if (asked.length < length) ask()
    },
  }
}

/** The same mistakes again, on their own. */
export function replayFlops(mistakes: readonly FlopSpot[]): FlopSource {
  const shown = mistakes.slice(0, 1)
  return {
    length: mistakes.length,
    spots: shown,
    answer() {
      const next = mistakes[shown.length]
      if (next) shown.push(next)
    },
  }
}
