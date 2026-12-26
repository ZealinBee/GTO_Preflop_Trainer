import { useEffect, useRef, useState } from 'react'
import { profiles } from '@/charts'
import { SIMPLIFIED, useActiveCharts } from '@/client/chartSets'
import type { HandClass } from '@/engine/cards'
import { actionFor, actionPct, NODES, PROFILE_IDS, type ChartSet, type Node, type ProfileId } from '@/engine/charts'
import { actionText, chartTitle, mixText, NODE_LABELS } from '@/engine/explain'
import { POSITIONS, type Position } from '@/engine/positions'
import { lineupsFor } from '@/engine/spots'
import { RangeGrid } from './RangeGrid'
import { Screen } from './Screen'
import { Segmented } from './Segmented'

const inOrder = (positions: Iterable<Position>): Position[] => {
  const wanted = new Set(positions)
  return POSITIONS.filter((p) => wanted.has(p))
}
/** Keeps a choice while it still makes sense, and otherwise takes the first one that does. */
const keep = (options: Position[], chosen: Position | undefined) =>
  chosen && options.includes(chosen) ? chosen : (options[0] as Position)

/** Turns the choices on screen into a chart, plus only the pickers that would change it. */
function resolve(charts: ChartSet, node: Node, wantHero?: Position, wantVillain?: Position, profile: ProfileId = 'regular') {
  const inNode = charts.charts.filter((c) => c.node === node)
  const lineups = inNode.flatMap((chart) => lineupsFor(chart).map((lineup) => ({ chart, ...lineup })))
  const heroes = inOrder(lineups.map((l) => l.hero))
  const hero = keep(heroes, wantHero)
  const mine = lineups.filter((l) => l.hero === hero)
  const villains = inOrder(mine.flatMap((l) => l.villain ?? []))
  const villain = keep(villains, wantVillain)
  const baseline = (mine.find((l) => l.villain === villain) ?? mine[0])!.chart
  return {
    chart: charts.against(baseline, profile),
    adjusted: PROFILE_IDS.some((id) => charts.against(baseline, id) !== baseline),
    hero,
    villain,
    heroes: inNode.length > 1 ? heroes : [],
    villains: new Set(mine.map((l) => l.chart)).size > 1 ? villains : [],
  }
}

function startingPoint(charts: ChartSet, id: string | undefined) {
  const chart = id ? charts.all.get(id) : undefined
  const lineup = chart && lineupsFor(chart)[0]
  return { node: chart?.node ?? NODES.find((n) => charts.charts.some((c) => c.node === n)) ?? 'unopened', hero: lineup?.hero, villain: lineup?.villain, profile: chart?.profile ?? ('regular' as ProfileId) }
}

interface Props {
  startAt?: string
  /** Start with the simplified charts, even in solver mode. */
  simplified?: boolean
}

export function Charts({ startAt, simplified = false }: Props) {
  const active = useActiveCharts()
  const solver = active?.name ? active : undefined
  const [source, setSource] = useState<'simplified' | 'solver'>(simplified ? 'simplified' : 'solver')
  const shown = source === 'solver' && solver ? solver : SIMPLIFIED
  return (
    <Screen path="/charts">
      {solver && (
        <div className="pt-3">
          <Segmented
            label="Which charts"
            options={['simplified', 'solver']}
            names={{ simplified: 'Simplified', solver: 'Solver' }}
            value={source}
            onChange={setSource}
          />
        </div>
      )}
      <Browser key={shown.key} charts={shown.set} startAt={startAt} />
    </Screen>
  )
}

function Browser({ charts, startAt }: { charts: ChartSet; startAt?: string }) {
  const [want, setWant] = useState(() => startingPoint(charts, startAt))
  const [hand, setHand] = useState<HandClass>()
  const { chart, adjusted, hero, villain, heroes, villains } = resolve(charts, want.node, want.hero, want.villain, want.profile)
  const raises = actionPct(chart, 'raise')
  const nodes = NODES.filter((node) => charts.charts.some((c) => c.node === node))

  // A link from Home can land on a scenario that starts off screen.
  const scenario = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // In a block, because some browsers return a promise here and React would take it for a cleanup function.
    void scenario.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [])

  return (
    <>
      <div role="group" aria-label="Scenario" className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 pt-3 pb-2 [scrollbar-width:none]">
        {nodes.map((node) => (
          <button
            key={node}
            ref={node === want.node ? scenario : undefined}
            type="button"
            aria-pressed={node === want.node}
            onClick={() => setWant({ ...want, node })}
            className={`h-11 shrink-0 rounded-[10px] px-3.5 text-[15px] whitespace-nowrap ${node === want.node ? 'bg-raised font-semibold inset-ring inset-ring-edge' : 'bg-surface text-muted'}`}
          >
            {NODE_LABELS[node]}
          </button>
        ))}
      </div>
      <div className="grid gap-2">
        {heroes.length > 0 && (
          <Choice label="You" options={heroes} value={hero} onChange={(p) => setWant({ ...want, hero: p })} />
        )}
        {villains.length > 0 && (
          <Choice label="Them" options={villains} value={villain} onChange={(p) => setWant({ ...want, hero, villain: p })} />
        )}
        {adjusted && (
          <Choice
            label="Type"
            options={PROFILE_IDS}
            names={{ regular: profiles.regular.label, nit: profiles.nit.label, loose_passive: profiles.loose_passive.label }}
            value={want.profile}
            onChange={(profile) => setWant({ ...want, profile })}
          />
        )}
      </div>

      <h1 className="mt-4 text-[20px] leading-tight font-[650] tracking-[-0.01em] text-balance">{chartTitle(chart)}</h1>
      {/* Above the grid, so it is on screen in a browser tab and not under a finger. */}
      <p aria-live="polite" className="mt-1 mb-3 min-h-6 text-[15px] leading-6 text-muted">
        {hand ? (
          <>
            <b className="mr-2 font-[650] text-ink">{hand}</b>
            <span className="text-ink">{chart.frequencies ? mixText(chart, hand) : actionText(chart, actionFor(chart, hand))}</span>
          </>
        ) : raises > 0 ? (
          `${actionText(chart, 'raise')} with ${raises.toFixed(1)}% of hands`
        ) : (
          'No raises here'
        )}
      </p>
      {chart.reason && <p className="-mt-1.5 mb-3 text-[13px] leading-[1.4] text-muted">{chart.reason}</p>}
      <RangeGrid chart={chart} hand={hand} onPick={setHand} />
      <p className="mt-3 pb-4 text-center text-[13px] text-muted">Tap a hand, or slide across the grid.</p>
    </>
  )
}

const CHOICES = { You: 'Your position', Them: 'Their position', Type: 'Type of opponent' } as const

interface ChoiceProps<T extends string> {
  label: keyof typeof CHOICES
  options: readonly T[]
  names?: Record<T, string>
  value: T
  onChange: (value: T) => void
}

function Choice<T extends string>({ label, ...rest }: ChoiceProps<T>) {
  return (
    <div className="grid grid-cols-[44px_1fr] items-center">
      <span className="text-[14px] text-muted">{label}</span>
      <Segmented label={CHOICES[label]} {...rest} />
    </div>
  )
}
