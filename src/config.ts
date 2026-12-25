export const APP_NAME = 'Preflop Trainer'

/** Starting guesses for the drill. Tune them here. */
export const DRILL = {
  sessionLength: 20,
  /** Share of questions by distance from a hand that plays differently. `far` is 3 or more. */
  distanceMix: { near: 0.7, middle: 0.25, far: 0.05 },
  /** At most this share of a session may be folds. */
  maxFoldShare: 0.55,
  /** How long a right answer stays up before the next question. */
  rightMs: 700,
  /** How long the right button stays lit after a wrong answer, before the sheet rises. */
  revealMs: 200,
  /** Next ignores taps for this long, so a fast second tap cannot skip the lesson. */
  nextGuardMs: 300,
} as const
