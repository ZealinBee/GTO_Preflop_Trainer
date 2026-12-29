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

/** Flop questions, graded by what a choice costs. Values are in bb unless noted. */
export const FLOPS = {
  /** A choice this close to the best one is right. */
  rightWithin: 0.1,
  /** This close, it is only close. Anything worse is a mistake. */
  closeWithin: 0.3,
  closeCredit: 0.5,
  /** Share of questions of each kind. */
  mix: { facing_bet: 0.6, facing_raise: 0.2, how_often: 0.2 },
  /** Share of the questions about a hand where only folding is right. */
  foldShare: 0.3,
  /** How long a right answer stays up. Longer than for the charts, because there is more to read. */
  rightMs: 1400,
  /** Hands that get here less often than this, compared with the most common one, are not asked about. */
  minWeight: 0.1,
  /**
   * A choice the solver makes at least this often, in percent, should be worth as much as the best one.
   * Where it is not, the solver has not settled, and the hand is not asked about.
   */
  settledPlay: 15,
  /** How often the button bets, in percent: "under half", "over half", then "most hands" above the second. Set where the solved flops leave gaps. */
  oftenLimits: [50, 67],
  /** An answer one step off still counts as close this many points from the limit. */
  oftenLeeway: 3,
  /** By how much the cheapest wrong choice costs: up to `gap` bb is this hard. */
  difficulty: [
    { gap: 0.3, elo: 1550 },
    { gap: 0.75, elo: 1400 },
    { gap: 1.5, elo: 1200 },
    { gap: 3, elo: 1000 },
    { gap: Infinity, elo: 700 },
  ],
  facingRaiseExtra: 100,
  /** With two right answers out of three, a guess is right twice as often. */
  twoRightDiscount: 250,
  oftenDifficulty: 1200,
  /** Share of questions by how much the cheapest wrong choice costs. */
  gapMix: { small: 0.5, middle: 0.3, large: 0.2 },
  smallGap: 0.75,
  middleGap: 1.5,
} as const
