import { CHART_SET } from '@/charts'
import { useActiveCharts } from '@/client/chartSets'
import { linkTo } from '@/client/navigate'
import { setLastMode, useLastMode, useProgress } from '@/client/useProgress'
import { CATEGORY_LABELS, chartTitle } from '@/engine/explain'
import { weakestAreas } from '@/engine/memory'
import { MODES } from '@/sync'
import { Screen } from './Screen'
import { Segmented } from './Segmented'
import { MODE_NAMES, primaryButton } from './ui'
import { WaitingNote } from './WaitingNote'

export function Home() {
  const { ratings, memory, stuck, settings } = useProgress()
  const active = useActiveCharts()
  const mode = useLastMode()
  const weak = memory && active ? weakestAreas(memory, 3).filter((w) => active.set.all.has(w.chartId)) : []
  const solver = mode === 'spots' && settings.chartMode === 'solver'

  return (
    <Screen
      path="/"
      footer={
        <>
          <WaitingNote />
          {solver ? (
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
      {memory && (
        <section className="mt-auto pt-6" data-testid="weakest">
          <h2 className="mb-2.5 text-[15px] font-semibold text-muted">{mode === 'spots' ? 'Weakest areas' : 'Weakest areas in Spots'}</h2>
          {weak.length === 0 ? (
            <p className="border-t border-line py-4 text-[15px] text-muted">
              {Object.keys(memory.skills).length === 0
                ? 'Your weakest areas appear here after your first Spots session.'
                : 'Nothing stands out yet. A few more sessions will show your weakest areas.'}
            </p>
          ) : (
            <ul>
              {weak.map((w) => (
                <li key={w.chartId + w.category} className="border-t border-line">
                  <a {...linkTo(`/charts?chart=${encodeURIComponent(w.chartId)}`)} className="flex min-h-14 items-center justify-between gap-3 py-2">
                    <span>
                      <span className="block leading-[1.3] font-[550]">{chartTitle(active!.set.byId(w.chartId))}</span>
                      <span className="block text-[13px] text-muted">{CATEGORY_LABELS[w.category]}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-semibold">{w.right} of {w.total}</span>
                      <span className="block text-[13px] text-muted">right</span>
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </Screen>
  )
}
