import { useProgress } from '@/client/useProgress'

/** One quiet line, and only when saving has actually failed. Never shown during a session. */
export function WaitingNote() {
  const { waiting, stuck } = useProgress()
  if (!stuck || waiting === 0) return null
  return (
    <p className="mb-2 text-center text-[13px] text-muted" role="status">
      {waiting} {waiting === 1 ? 'answer' : 'answers'} saved on this phone, waiting to sync.
    </p>
  )
}
