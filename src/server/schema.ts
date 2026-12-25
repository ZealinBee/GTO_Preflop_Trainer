import { boolean, doublePrecision, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

const time = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' })

export const sessions = pgTable('sessions', {
  id: uuid().primaryKey(),
  mode: text().notNull(),
  startedAt: time('started_at').notNull(),
  endedAt: time('ended_at'),
})

export const decisions = pgTable(
  'decisions',
  {
    id: uuid().primaryKey(),
    sessionId: uuid('session_id').notNull().references(() => sessions.id),
    /** Groups the decisions of one full hand. Null for single spots. */
    handId: uuid('hand_id'),
    createdAt: time('created_at').notNull(),
    mode: text().notNull(),
    chartSet: text('chart_set').notNull(),
    chartId: text('chart_id').notNull(),
    handClass: text('hand_class').notNull(),
    heroPosition: text('hero_position').notNull(),
    villainPosition: text('villain_position'),
    villainProfile: text('villain_profile'),
    chosenAction: text('chosen_action').notNull(),
    correctAction: text('correct_action').notNull(),
    credit: doublePrecision().notNull(),
    /** Null when no comparable hand plays differently. */
    distance: integer(),
    difficulty: integer().notNull(),
    eloBefore: doublePrecision('elo_before').notNull(),
    eloAfter: doublePrecision('elo_after').notNull(),
    responseMs: integer('response_ms').notNull(),
    isReplay: boolean('is_replay').notNull(),
  },
  (t) => [index('decisions_mode_created_at').on(t.mode, t.createdAt, t.id)],
)

/** Failed passcode tries only. */
export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: uuid().primaryKey().defaultRandom(),
    /** A keyed hash, so no address is stored. */
    source: text().notNull(),
    createdAt: time('created_at').notNull(),
  },
  (t) => [index('login_attempts_created_at').on(t.createdAt)],
)
