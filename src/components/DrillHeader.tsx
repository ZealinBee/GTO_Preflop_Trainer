import type { MouseEvent } from 'react'

interface Props {
  /** The question on screen, from 1. */
  at: number
  answered: number
  length: number
  className?: string
  onClose: () => void
}

export function DrillHeader({ at, answered, length, className = '', onClose }: Props) {
  const close = (e: MouseEvent) => {
    e.stopPropagation()
    onClose()
  }
  return (
    <header className={`shrink-0 ${className}`}>
      <div className="flex h-11 items-center justify-between pr-1.5 pl-4">
        <p className="text-[15px] text-dim">
          <span className="font-semibold text-ink">{at}</span> of {length}
        </p>
        <button type="button" aria-label="End session" onClick={close} className="grid size-11 place-items-center text-muted">
          <svg viewBox="0 0 18 18" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
            <path d="M4 4l10 10M14 4L4 14" />
          </svg>
        </button>
      </div>
      <div className="mx-4 h-0.5 bg-raised">
        <div className="h-full bg-muted" style={{ width: `${(answered / length) * 100}%` }} />
      </div>
    </header>
  )
}
