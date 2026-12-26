import { useEffect, useRef, useState } from 'react'
import { charts } from '@/charts'
import type { HandClass } from '@/engine/cards'
import { actionFor, handsWith, NODES, type Node } from '@/engine/charts'
import { actionText, chartTitle, NODE_LABELS } from '@/engine/explain'
import { POSITIONS, type Position } from '@/engine/positions'
import { rangePct } from '@/engine/range'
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
function resolve(node: Node, wantHero?: Position, wantVillain?: Position) {
  const inNode = charts.charts.filter((c) => c.node === node)
  const lineups = inNode.flatMap((chart) => lineupsFor(chart).map((lineup) => ({ chart, ...lineup })))
  const heroes = inOrder(lineups.map((l) => l.hero))
  const hero = keep(heroes, wantHero)
  const mine = lineups.filter((l) => l.hero === hero)
  const villains = inOrder(mine.flatMap((l) => l.villain ?? []))
  const villain = keep(villains, wantVillain)
  const chart = (mine.find((l) => l.villain === villain) ?? mine[0])!.chart
  return {
    chart,
    hero,
    villain,
    heroes: inNode.length > 1 ? heroes : [],
    villains: new Set(mine.map((l) => l.chart)).size > 1 ? villains : [],
  }
}

function startingPoint(id: string | undefined) {
  const chart = charts.charts.find((c) => c.id === id)
  const lineup = chart && lineupsFor(chart)[0]
  return { node: chart?.node ?? ('unopened' as Node), hero: lineup?.hero, villain: lineup?.villain }
}

export function Charts({ startAt }: { startAt?: string }) {
  const [want, setWant] = useState(() => startingPoint(startAt))
  const [hand, setHand] = useState<HandClass>()
  const { chart, hero, villain, heroes, villains } = resolve(want.node, want.hero, want.villain)
  const raises = handsWith(chart, 'raise')

  // A link from Home can land on a scenario that starts off screen.
  const scenario = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // In a block, because some browsers return a promise here and React would take it for a cleanup function.
    void scenario.current?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [])

  return (
    <Screen path="/charts">
      <div role="group" aria-label="Scenario" className="-mx-4 flex shrink-0 gap-1.5 overflow-x-auto px-4 pt-3 pb-2 [scrollbar-width:none]">
        {NODES.map((node) => (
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
      </div>

      <h1 className="mt-4 text-[20px] leading-tight font-[650] tracking-[-0.01em] text-balance">{chartTitle(chart)}</h1>
      {/* Above the grid, so it is on screen in a browser tab and not under a finger. */}
      <p aria-live="polite" className="mt-1 mb-3 min-h-6 text-[15px] leading-6 text-muted">
        {hand ? (
          <>
            <b className="mr-2 font-[650] text-ink">{hand}</b>
            <span className="text-ink">{actionText(chart, actionFor(chart, hand))}</span>
          </>
        ) : raises.length > 0 ? (
          `${actionText(chart, 'raise')} with ${rangePct(raises).toFixed(1)}% of hands`
        ) : (
          'Call or fold only'
        )}
      </p>
      <RangeGrid chart={chart} hand={hand} onPick={setHand} />
      <p className="mt-3 pb-4 text-center text-[13px] text-muted">Tap a hand, or slide across the grid.</p>
    </Screen>
  )
}

function Choice({ label, ...rest }: { label: string; options: Position[]; value: Position; onChange: (p: Position) => void }) {
  return (
    <div className="grid grid-cols-[44px_1fr] items-center">
      <span className="text-[14px] text-muted">{label}</span>
      <Segmented label={label === 'You' ? 'Your position' : 'Their position'} {...rest} />
    </div>
  )
}
