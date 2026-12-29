import { useEffect, useState, type PointerEvent, type ReactNode } from 'react'
import { SIMPLIFIED, useActiveCharts } from '@/client/chartSets'
import { linkTo } from '@/client/navigate'
import { progress, useLastMode } from '@/client/useProgress'
import { cardsOf } from '@/engine/cards'
import { chartTitle, NODE_LABELS } from '@/engine/explain'
import { ANY_HAND, splitFlopChartId } from '@/engine/flop'
import { FLOP_NODE_LABELS, FLOP_NODE_TITLES, HAND_TYPE_LABELS } from '@/engine/flop-explain'
import { MODES, type Mode, type Stats as StatsData, type Tally } from '@/sync'
import { MiniCards } from './Cards'
import { Screen } from './Screen'
import { Segmented } from './Segmented'
import { MODE_NAMES } from './ui'

/** Fewer answers than this say nothing useful as a percentage. */
const ENOUGH = 5

async function load(mode: Mode): Promise<StatsData> {
  await progress().flush()
  const response = await fetch(`/api/stats?mode=${mode}`, { signal: AbortSignal.timeout(20_000) })
  if (response.status === 401) window.location.assign('/unlock')
  if (!response.ok) throw new Error(`Stats failed with ${response.status}`)
  return (await response.json()) as StatsData
}

export function Stats() {
  const last = useLastMode()
  const [chosen, setMode] = useState<Mode>()
  const mode = chosen ?? last
  return (
    <Screen path="/stats">
      <h1 className="pt-5 pb-3 text-[22px] leading-tight font-[650] tracking-[-0.01em]">Stats</h1>
      <div className="mb-6">
        <Segmented label="Which stats" options={MODES} names={MODE_NAMES} value={mode} onChange={setMode} />
      </div>
      <ModeStats key={mode} mode={mode} />
    </Screen>
  )
}

function ModeStats({ mode }: { mode: Mode }) {
  const [stats, setStats] = useState<StatsData>()
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)

  useEffect(() => {
    let current = true
    load(mode).then(
      (loaded) => current && setStats(loaded),
      () => current && setFailed(true),
    )
    return () => void (current = false)
  }, [mode, tries])

  return (
    <>
      {stats ? (
        <Report stats={stats} mode={mode} />
      ) : failed ? (
        <div>
          <p className="text-muted">Your stats could not be loaded. They need a connection.</p>
          <button
            type="button"
            className="mt-4 h-12 rounded-xl px-5 font-[550] inset-ring inset-ring-edge"
            onClick={() => {
              setFailed(false)
              setTries(tries + 1)
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <p className="text-muted">Loading</p>
      )}
    </>
  )
}

function Report({ stats, mode }: { stats: StatsData; mode: Mode }) {
  const active = useActiveCharts()
  const graded = mode === 'hands' ? SIMPLIFIED : active
  if (stats.answers === 0 && stats.ratings.length === 0) return <p className="text-muted">Your stats appear here after your first session.</p>
  const known = graded?.set.all ?? new Map()
  /** Full hands link to the simplified charts even while solver mode is on. */
  const linkFor = (id: string) => linkTo(`/charts?chart=${encodeURIComponent(id)}${mode === 'hands' ? '&from=simplified' : ''}`)
  const flops = mode === 'flops'
  const missed = flops ? [] : stats.mostMissed.filter((m) => known.has(m.chartId))
  const from = stats.answers === 1 ? 'From your only answer so far.' : `From your last ${stats.answers} answers${!flops && graded?.name ? ` graded by ${graded.name}` : ''}, not counting replays.`
  return (
    <div className="grid gap-7 pb-6">
      <Section title={stats.ratings.length > 1 ? `Rating, last ${stats.ratings.length} sessions` : 'Rating'}>
        <RatingLine points={stats.ratings} />
      </Section>
      <Section title="Accuracy by scenario">
        {stats.byNode.map(({ node, ...t }) => <Bar key={node} label={{ ...NODE_LABELS, ...FLOP_NODE_LABELS }[node]} tally={t} />)}
      </Section>
      <Section title={flops ? 'Accuracy by type of hand' : 'Accuracy by position'}>
        {stats.byPosition.map(({ position, ...t }) => <Bar key={position} label={position} tally={t} />)}
        {stats.byType.map(({ type, ...t }) => <Bar key={type} label={HAND_TYPE_LABELS[type]} tally={t} />)}
        <p className="mt-2 text-[13px] text-muted">
          {from}
        </p>
      </Section>
      {flops && stats.mostMissed.length > 0 && (
        <Section title="Most-missed flops">
          <ul className="mt-1">
            {stats.mostMissed.map((m) => {
              const { node, flop } = splitFlopChartId(m.chartId)
              return (
                <li key={m.chartId + m.handClass} className="flex min-h-16 items-center justify-between gap-3 border-t border-line py-2">
                  <span>
                    <span className="flex items-center gap-2.5">
                      {m.handClass !== ANY_HAND && <MiniCards cards={cardsOf(m.handClass)} />}
                      {m.handClass !== ANY_HAND && <span className="text-[13px] text-muted">on</span>}
                      <MiniCards cards={cardsOf(flop)} />
                    </span>
                    <span className="mt-1 block text-[13px] text-muted">{FLOP_NODE_TITLES[node]}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold">
                    missed {m.total - m.right} of {m.total}
                  </span>
                </li>
              )
            })}
          </ul>
        </Section>
      )}
      {missed.length > 0 && (
        <Section title="Most-missed hands">
          <ul className="mt-1">
            {missed.map((m) => (
              <li key={m.chartId + m.handClass} className="border-t border-line">
                <a {...linkFor(m.chartId)} className="flex min-h-14 items-center justify-between gap-3 py-2">
                  <span>
                    <span className="block leading-[1.3] font-[550]">{m.handClass}</span>
                    <span className="block text-[13px] text-muted">{chartTitle(known.get(m.chartId)!)}</span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold">
                    missed {m.total - m.right} of {m.total}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section>
    <h2 className="mb-1.5 text-[15px] font-semibold text-muted">{title}</h2>
    {children}
  </section>
)

/** Neutral on purpose: amber and teal already mean raise and call. */
function Bar({ label, tally: { right, total } }: { label: string; tally: Tally }) {
  const pct = Math.round((right / total) * 100)
  return (
    <div className="grid h-[30px] grid-cols-[122px_1fr_auto] items-center gap-2.5 text-[14px]">
      <span>{label}</span>
      {total < ENOUGH ? (
        <span className="col-span-2 text-right text-[13px] text-muted">Not enough yet</span>
      ) : (
        <>
          <span className="h-2 rounded-r bg-raised">
            <span className="block h-full rounded-r bg-muted" style={{ width: `${pct}%` }} />
          </span>
          <span className="w-10 text-right font-semibold">{pct}%</span>
        </>
      )}
    </div>
  )
}

function RatingLine({ points }: { points: StatsData['ratings'] }) {
  const [picked, setPicked] = useState<number>()
  const at = Math.min(picked ?? points.length - 1, points.length - 1)
  const shown = points[at]
  if (!shown) return null

  const elos = points.map((p) => p.elo)
  const [low, high] = [Math.min(...elos), Math.max(...elos)]
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 100 : 100)
  const y = (elo: number) => (high === low ? 50 : 100 - ((elo - low) / (high - low)) * 100)
  const pick = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - box.left) / box.width) * (points.length - 1))
    setPicked(Math.min(Math.max(i, 0), points.length - 1))
  }

  return (
    <>
      <p className="flex items-baseline gap-2.5">
        <span className="text-[34px] leading-tight font-semibold tracking-[-0.03em]">{Math.round(shown.elo)}</span>
        <span className="text-[13px] text-muted">{new Date(shown.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span>
      </p>
      {points.length > 1 && (
        <div className="mt-2 grid grid-cols-[1fr_auto] gap-3">
          <div
            role="img"
            aria-label={`Rating from ${Math.round(elos[0]!)} to ${Math.round(elos.at(-1)!)} over ${points.length} sessions. Lowest ${Math.round(low)}, highest ${Math.round(high)}.`}
            className="relative my-1.5 ml-1.5 h-28 touch-pan-y"
            onPointerDown={pick}
            onPointerMove={pick}
            onPointerLeave={() => setPicked(undefined)}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
              <g className="stroke-line" strokeWidth="1">
                {[0, 100].map((v) => <path key={v} d={`M0 ${v}H100`} vectorEffect="non-scaling-stroke" />)}
                {picked !== undefined && <path d={`M${x(at)} 0V100`} className="stroke-edge" vectorEffect="non-scaling-stroke" />}
              </g>
              <polyline
                points={points.map((p, i) => `${x(i)},${y(p.elo)}`).join(' ')}
                fill="none"
                className="stroke-ink"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <span
              className="absolute size-2.5 -translate-1/2 rounded-full bg-light ring-2 ring-ground"
              style={{ left: `${x(at)}%`, top: `${y(shown.elo)}%` }}
            />
          </div>
          <div className="flex flex-col justify-between text-[12px] text-muted" aria-hidden>
            <span>{Math.round(high)}</span>
            {high !== low && <span>{Math.round(low)}</span>}
          </div>
        </div>
      )}
    </>
  )
}
