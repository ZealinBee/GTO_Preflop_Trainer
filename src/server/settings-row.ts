import { eq } from 'drizzle-orm'
import { DEFAULT_SETTINGS, type ChartMode, type Settings } from '../sync'
import type { Db } from './db'
import { settings } from './schema'

export const SETTINGS_ID = 1

export async function readSettings(db: Db): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, SETTINGS_ID))
  if (!row) return DEFAULT_SETTINGS
  const { chartMode, activeSetId, sessionLength, startElo, reviewedCharts, updatedAt } = row
  return {
    // A deleted set leaves nothing to grade with, whatever the mode says.
    chartMode: activeSetId ? (chartMode as ChartMode) : 'simplified',
    activeSetId,
    sessionLength,
    startElo,
    reviewedCharts,
    updatedAt: updatedAt.toISOString(),
  }
}
