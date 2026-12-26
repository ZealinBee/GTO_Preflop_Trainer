import type { SolverSet } from '../src/engine/solver'
import type { DecisionRecord, SessionRecord } from '../src/sync'

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const at = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 1000).toISOString()

export const session = (n = 1, change: Partial<SessionRecord> = {}): SessionRecord => ({
  id: uuid(900 + n), mode: 'spots', startedAt: at(0), endedAt: null, ...change,
})

/** Answer number `n`, given `n` seconds in. Every third one is wrong. */
export const decision = (n: number, change: Partial<DecisionRecord> = {}): DecisionRecord => ({
  id: uuid(n), sessionId: uuid(901), handId: null, createdAt: at(n), mode: 'spots', chartSet: 'draft-1', chartId: 'rfi_BTN',
  handClass: 'K9o', heroPosition: 'BTN', villainPosition: null, villainProfile: null, chosenAction: 'raise',
  correctAction: n % 3 ? 'raise' : 'fold', credit: n % 3 ? 1 : 0, distance: 1, difficulty: 1500, responseMs: 900, isReplay: false,
  ...change,
})

/** The example from the handoff. */
export const HANDOFF_SET: SolverSet = {
  name: 'My 100bb set',
  stackBb: 100,
  spots: [
    { id: 'rfi_BTN', node: 'unopened', hero: ['BTN'], villain: [], raiseTo: 2.5, hands: { K9o: { raise: 1 }, K7o: { raise: 0.4, fold: 0.6 } } },
  ],
}
