import type { MouseEvent } from 'react'
import { useProgress } from '@/client/useProgress'
import { primaryButton } from './ui'
import { WaitingNote } from './WaitingNote'

export function Home({ onTrain }: { onTrain: () => void }) {
  const { ratings, stuck } = useProgress()
  const train = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    onTrain()
  }
  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col px-4 pt-[env(safe-area-inset-top)] pb-[calc(12px+env(safe-area-inset-bottom))]">
      <div className="pt-7">
        <h1 className="text-[15px] font-semibold text-muted">Spots rating</h1>
        <p className="mt-1.5 mb-2 min-h-[72px] text-[72px] leading-none font-semibold tracking-[-0.035em] font-stretch-[92%]" data-testid="rating">
          {ratings ? Math.round(ratings.spots.elo) : <span className="text-dim">–</span>}
        </p>
        <p className="text-[13px] text-muted">
          {ratings || !stuck
            ? 'A personal training score, not a real poker rating.'
            : 'Your rating appears once this phone is back online. You can still train.'}
        </p>
      </div>
      <div className="mt-auto">
        <WaitingNote />
        <p className="mb-3 text-center text-[13px] text-muted">Draft charts, not yet reviewed</p>
        {/* A real link, so it still works before the page has finished loading. */}
        <a href="/train" onClick={train} className={primaryButton}>
          Train
        </a>
      </div>
    </main>
  )
}
