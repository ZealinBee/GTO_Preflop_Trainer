import type { MouseEvent } from 'react'

/** Changes the address without asking the server, so it works with no connection. */
export const go = (path: string): void => window.history.pushState(null, '', path)

/** Props for a real link that switches in place, but still opens in a new tab when asked to. */
export const linkTo = (path: string) => ({
  href: path,
  onClick: (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return
    e.preventDefault()
    go(path)
  },
})
