/** Preflop acting order. */
export const POSITIONS = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'] as const
export type Position = (typeof POSITIONS)[number]

export const isPosition = (text: string): text is Position => (POSITIONS as readonly string[]).includes(text)

/** True when `a` acts before `b` in the first round of preflop betting. */
export const actsBefore = (a: Position, b: Position): boolean => POSITIONS.indexOf(a) < POSITIONS.indexOf(b)
