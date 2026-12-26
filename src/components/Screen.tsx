import type { ReactNode } from 'react'
import { linkTo } from '@/client/navigate'

const TABS = [
  { path: '/', label: 'Train' },
  { path: '/stats', label: 'Stats' },
  { path: '/charts', label: 'Charts' },
  { path: '/settings', label: 'Settings' },
]

/** A screen with the tab bar. `footer` stays above the tabs while the content scrolls. */
export function Screen({ path, children, footer }: { path: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="mx-auto flex h-dvh max-w-[480px] flex-col pt-[env(safe-area-inset-top)]">
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4">{children}</main>
      {footer && <div className="shrink-0 px-4 pt-3 pb-3">{footer}</div>}
      <nav className="shrink-0 border-t border-line pb-[env(safe-area-inset-bottom)]">
        <ul className="grid h-[52px] grid-cols-4">
          {TABS.map((tab) => (
            <li key={tab.path}>
              <a
                {...linkTo(tab.path)}
                aria-current={tab.path === path ? 'page' : undefined}
                className={`grid h-full place-items-center text-[14px] ${tab.path === path ? 'font-[650]' : 'font-medium text-muted'}`}
              >
                {tab.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
