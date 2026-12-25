import Link from 'next/link'
import { primaryButton } from '@/components/ui'
import { APP_NAME, DRILL } from '@/config'

export default function Home() {
  return (
    <main className="mx-auto flex h-dvh max-w-[480px] flex-col px-4 pt-[env(safe-area-inset-top)] pb-[calc(12px+env(safe-area-inset-bottom))]">
      <div className="pt-10">
        <h1 className="text-[40px] leading-[1.05] font-[650] tracking-[-0.025em]">{APP_NAME}</h1>
        <p className="mt-3 max-w-[30ch] text-muted">
          {DRILL.sessionLength} preflop decisions at a six-max table, 100bb deep.
        </p>
      </div>
      <div className="mt-auto">
        <p className="mb-3 text-center text-[13px] text-muted">Draft charts, not yet reviewed</p>
        <Link href="/train" className={primaryButton}>
          Train
        </Link>
      </div>
    </main>
  )
}
