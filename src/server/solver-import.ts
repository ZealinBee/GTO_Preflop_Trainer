import { z } from 'zod'
import { charts } from '../charts'
import { ACTIONS, NODES } from '../engine/charts'
import { POSITIONS } from '../engine/positions'
import { findProblems, type Problem, type SolverSet } from '../engine/solver'

export const MAX_IMPORT_BYTES = 2_000_000

const position = z.enum(POSITIONS, { error: `is not a position. Use ${POSITIONS.join(', ')}` })
const action = z.enum(ACTIONS, { error: `is not an action. Use ${ACTIONS.join(', ')}` })

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  stackBb: z.number(),
  spots: z
    .array(
      z.object({
        // "|" and "@" separate parts of ids elsewhere in the app.
        id: z.string().regex(/^[^|@]{1,60}$/, 'must be 1 to 60 characters, without "|" or "@"'),
        node: z.enum(NODES, { error: `is not a node. Use ${NODES.join(', ')}` }),
        hero: z.array(position).min(1),
        villain: z.array(position),
        raiseTo: z.union([z.number(), z.string(), z.null()], { error: 'must be a number, a multiple like "2.7x", "allin" or null' }),
        hands: z.record(z.string(), z.partialRecord(action, z.number({ error: 'must be a number' }).min(0).max(1))),
      }),
    )
    .min(1)
    .max(400),
})

/** Says where a schema problem is in words the owner can act on. */
function toProblem(issue: z.core.$ZodIssue, raw: unknown): Problem {
  const [top, index, field, ...rest] = issue.path
  if (top !== 'spots' || typeof index !== 'number') {
    return { message: `${issue.path.join('.') || 'The file'}: ${issue.message}` }
  }
  const id = (raw as { spots?: { id?: unknown }[] }).spots?.[index]?.id
  const spot = typeof id === 'string' && id ? id : `spot ${index + 1}`
  if (field === 'hands' && rest.length > 0) {
    return { spot, hand: String(rest[0]), message: `${rest.slice(1).join('.')} ${issue.message}`.trim() }
  }
  return { spot, message: `${[field, ...rest].filter((p) => p !== undefined).join('.')} ${issue.message}`.trim() }
}

export type ImportResult = { set: SolverSet } | { problems: Problem[] }

export function readSolverSet(json: string): ImportResult {
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    return { problems: [{ message: 'The file is not valid JSON.' }] }
  }
  const parsed = schema.safeParse(raw)
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => toProblem(issue, raw)) }
  const problems = findProblems(parsed.data, charts)
  return problems.length > 0 ? { problems } : { set: parsed.data }
}
