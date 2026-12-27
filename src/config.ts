export const APP_NAME = 'Preflop Trainer'

/** Starting guesses for the drill. Tune them here. */
/** What Settings offers for the length of a session. */
export const SESSION_LENGTHS = [10, 20, 30, 40] as const
export const START_ELO = { min: 400, max: 2400 } as const

export const DRILL = {
  /** Until Settings says otherwise. */
  sessionLength: 20,
  /** Share of questions by distance from a hand that plays differently. `far` is 3 or more. */
  distanceMix: { near: 0.7, middle: 0.25, far: 0.05 },
  /** At most this share of a session may be folds. */
  maxFoldShare: 0.55,
  /** Share of questions taken from the `weakestSkills` weakest skills. */
  weakShare: 0.4,
  weakestSkills: 10,
  /** Questions this close to the rating are this many times as likely. The first target to give way. */
  eloWindow: 200,
  eloPreference: 3,
  /** A missed hand comes back after this many decisions. */
  returnAfter: { min: 5, max: 10 },
  /** At most this share of a session goes to hands missed in earlier sessions. */
  maxCarriedShare: 0.4,
  /** How long a right answer stays up before the next question. */
  rightMs: 700,
  /** How long the right button stays lit after a wrong answer, before the sheet rises. */
  revealMs: 200,
  /** Next ignores taps for this long, so a fast second tap cannot skip the lesson. */
  nextGuardMs: 300,
} as const

/** Full hands: whole preflop hands against typical micro-stakes players. */
export const HANDS = {
  /** A fold, or a free check, this far from any hand that plays differently is obvious. */
  obviousDistance: 3,
  /** Share of hands kept when that is all hero would do. */
  keepObvious: 0.1,
  maxFoldShare: DRILL.maxFoldShare,
  /**
   * How often to look for a hand where hero acts at least twice, and how many deals to spend looking.
   * About 40% of hands end up that way. The limit matters in the big blind, where a second decision
   * nearly always means a premium hand, so insisting on one would give the hand away.
   */
  actAgainShare: 0.5,
  actAgainDeals: 150,
  /** How long each opponent's move stays up. */
  moveMs: 180,
} as const

/** The personal training score. Difficulty is set by how borderline the hand is, then by the situation. */
export const ELO = {
  start: 1000,
  /** By distance 1, 2 and 3. Anything further uses `far`. */
  byDistance: [1500, 1250, 1000],
  far: 700,
  byNode: {
    unopened: 0,
    facing_limp: 50,
    facing_open: 100,
    facing_open_and_call: 250,
    facing_open_and_3bet: 250,
    facing_3bet: 200,
    facing_4bet: 200,
    facing_jam: 200,
  },
  /** The rating moves faster for the first `newDecisions` answers. */
  newDecisions: 30,
  kNew: 32,
  k: 16,
} as const
