import { CHART_SET } from '@/charts'
import { useActiveCharts } from '@/client/chartSets'
import { linkTo } from '@/client/navigate'
import { setLastMode, useLastMode, useProgress } from '@/client/useProgress'
import { CATEGORY_LABELS, chartTitle } from '@/engine/explain'
import type { HandCategory } from '@/engine/cards'
import { ANY_HAND, type FlopNode, type HandType } from '@/engine/flop'
import { FLOP_NODE_TITLES, HAND_TYPE_LABELS } from '@/engine/flop-explain'
import { weakestAreas, type WeakArea } from '@/engine/memory'
import { MODES } from '@/sync'
import { Screen } from './Screen'
import { Segmented } from './Segmented'
import { MODE_NAMES, primaryButton } from './ui'
import { WaitingNote } from './WaitingNote'

interface WeakRow extends WeakArea {
  title: string
  detail: string
  /** Flops have no chart to open. */
  link?: string
}

export function Home() {
  const { ratings, memory, flopMemory, stuck, settings } = useProgress()
  const active = useActiveCharts()
  const mode = useLastMode()
  const flops = mode === 'flops'
  /** Full hands show the areas from Spots, which cover the same charts. */
  const past = flops ? flopMemory : memory
  const weak: WeakRow[] = !past || !active ? [] : flops
    ? weakestAreas(past, 3).map((w) => ({
        ...w,
        title: FLOP_NODE_TITLES[w.chartId as FlopNode],
        detail: w.category === ANY_HAND ? 'Every flop' : HAND_TYPE_LABELS[w.category as HandType],
      }))
    : weakestAreas(past, 3).filter((w) => active.set.all.has(w.chartId)).map((w) => ({
        ...w,
        title: chartTitle(active.set.byId(w.chartId)),
        detail: CATEGORY_LABELS[w.category as HandCategory],
        link: `/charts?chart=${encodeURIComponent(w.chartId)}`,
      }))
  const solver = mode === 'spots' && settings.chartMode === 'solver'

  return (
    <Screen
      path="/"
      footer={
        <>
          <WaitingNote />
          {flops ? (
            <p className="mb-3 text-center text-[13px] text-muted">Button against big blind, graded by a solver</p>
          ) : solver ? (
            <p className="mb-3 text-center text-[13px] text-muted">Graded by {active?.name ?? 'your solver set'}</p>
          ) : (
            settings.reviewedCharts !== CHART_SET && (
              <p className="mb-3 text-center text-[13px] text-muted">Draft charts, not yet reviewed</p>
            )
          )}
          <div className="mb-3">
            <Segmented label="What to train" options={MODES} names={MODE_NAMES} value={mode} onChange={setLastMode} />
          </div>
          <a {...linkTo('/train')} className={primaryButton} data-testid="train">
            Train
          </a>
        </>
      }
    >
      <div className="pt-7 tiny:pt-4">
        <h1 className="text-[15px] font-semibold text-muted">{MODE_NAMES[mode]} rating</h1>
        <p className="mt-1.5 mb-2 min-h-[72px] text-[72px] leading-none font-semibold tracking-[-0.035em] font-stretch-[92%]" data-testid="rating">
          {ratings ? Math.round(ratings[mode].elo) : <span className="text-dim">–</span>}
        </p>
        <p className="text-[13px] text-muted">
          {ratings || !stuck
            ? 'A personal training score, not a real poker rating.'
            : 'Your rating appears once this phone is back online. You can still train.'}
        </p>
      </div>
      {past && (
        <section className="mt-auto pt-6" data-testid="weakest">
          <h2 className="mb-2.5 text-[15px] font-semibold text-muted">{mode === 'hands' ? 'Weakest areas in Spots' : 'Weakest areas'}</h2>
          {weak.length === 0 ? (
            <p className="border-t border-line py-4 text-[15px] text-muted">
              {Object.keys(past.skills).length === 0
                ? `Your weakest areas appear here after your first ${flops ? 'Flops' : 'Spots'} session.`
                : 'Nothing stands out yet. A few more sessions will show your weakest areas.'}
            </p>
          ) : (
            <ul>
              {weak.map((w) => {
                const row = (
                  <>
                    <span>
                      <span className="block leading-[1.3] font-[550]">{w.title}</span>
                      <span className="block text-[13px] text-muted">{w.detail}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold">{w.right} of {w.total}</span>
                      <span className="block text-[13px] text-muted">right</span>
                    </span>
                  </>
                )
                const look = 'flex min-h-14 items-center justify-between gap-3 py-2'
                return (
                  <li key={w.chartId + w.category} className="border-t border-line">
                    {w.link ? <a {...linkTo(w.link)} className={look}>{row}</a> : <div className={look}>{row}</div>}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </Screen>
  )
}
