import { expect, test } from '@playwright/test'
import file from '../data/flops.json' with { type: 'json' }
import { DRILL, FLOPS } from '../src/config'
import { NEW_RATING } from '../src/engine/elo'
import { compileFlops, flopCredit, HOW_OFTEN, type FlopChoice, type FlopSpot, type RawFlops } from '../src/engine/flop'
import { flopHeading, flopReason } from '../src/engine/flop-explain'
import { createFlopPicker } from '../src/engine/flop-picker'
import { EMPTY_MEMORY } from '../src/engine/memory'
import { createRng } from '../src/engine/rng'

const flops = compileFlops(file as RawFlops)
const choicesOf = (s: FlopSpot): readonly FlopChoice[] => (s.solved ? ['fold', 'call', 'raise'] : HOW_OFTEN)
/** The questions of a session, given which ones are answered wrongly. */
function dealt(seed: number, wrong: (i: number) => boolean) {
  const picker = createFlopPicker(flops, createRng(seed), { length: DRILL.sessionLength, memory: EMPTY_MEMORY, rating: NEW_RATING }, { ...DRILL, ...FLOPS })
  for (let i = 0; i < picker.length; i++) picker.answer(wrong(i) ? 0 : 1)
  return picker.spots
}

test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)
})

test('plays a full session of flops, explains the mistakes and saves everything', async ({ page }) => {
  test.setTimeout(120_000)
  const wrong = (i: number) => i % 3 === 1
  const spots = dealt(11, wrong)
  const sent = new Map<string, { mode: string; chartId: string; credit: number; isReplay: boolean }>()
  page.on('response', async (r) => {
    if (r.url().endsWith('/api/sync') && r.ok()) for (const d of (r.request().postDataJSON() as { decisions: { id: string }[] }).decisions) sent.set(d.id, d as never)
  })
  await page.goto('/train?seed=11&mode=flops')

  let mistakes = 0
  for (const [i, spot] of spots.entries()) {
    await expect(page.locator('header')).toContainText(`${i + 1} of 20`, { timeout: 8_000 })
    const choices = choicesOf(spot)
    await expect(page.locator('[data-action]')).toHaveCount(3)
    await expect(page.getByTestId('board').getByRole('img')).toHaveCount(3)
    await expect(page.getByTestId('hero-cards')).toHaveCount(spot.cards ? 1 : 0)
    // Everything fits, and nothing scrolls while deciding.
    expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth)).toBe(true)

    const chosen = wrong(i) ? choices.find((c) => flopCredit(spot, c) === 0)! : spot.correct
    await page.locator(`[data-action=${chosen}]`).click()
    if (!wrong(i)) continue
    mistakes++
    const sheet = page.getByTestId('feedback')
    await expect(sheet.getByRole('heading', { level: 1 })).toHaveText(flopHeading(spot, chosen, 0))
    await expect(sheet).toContainText(flopReason(flops, spot, chosen))
    await expect(sheet.getByTestId('worth')).toHaveCount(spot.solved ? 1 : 0)
    const button = sheet.getByRole('button')
    await expect(button).toBeInViewport({ ratio: 1 })
    await page.waitForTimeout(DRILL.nextGuardMs + 30)
    await button.click()
  }

  await expect(page.getByTestId('score')).toContainText(`${20 - mistakes} / 20`)
  await expect(page.getByTestId('rating-change')).toBeVisible({ timeout: 10_000 })
  await expect.poll(() => sent.size, { timeout: 15_000 }).toBe(20)
  expect([...sent.values()].every((d) => d.mode === 'flops')).toBe(true)

  // A mistake can be opened again, and replayed.
  await page.getByTestId('review').getByRole('listitem').first().getByRole('button').click()
  await page.getByRole('button', { name: 'Back to the review' }).click()
  await page.getByRole('button', { name: `Replay ${mistakes} mistakes` }).click()
  await expect(page.locator('header')).toContainText(`1 of ${mistakes}`)
})

test('a right answer can be opened, and only the best choice lights up', async ({ page }) => {
  const [spot] = dealt(5, () => false)
  await page.goto('/train?seed=5&mode=flops')
  await page.locator(`[data-action=${spot!.correct}]`).click()
  await expect(page.locator('p[aria-live]')).toContainText('Right.')
  await page.locator('p[aria-live]').click()
  await expect(page.getByTestId('feedback').getByRole('heading', { level: 1 })).toHaveText(/ is right$/)
})

test('flops work without a connection once the app has been open', async ({ page, context }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Flops' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Flops rating')
  await page.waitForLoadState('networkidle')
  await context.setOffline(true)
  await page.getByTestId('train').click()
  await expect(page.locator('[data-action]')).toHaveCount(3)
  await page.getByRole('button', { name: 'End session' }).click()
  await context.setOffline(false)
})

test('Stats follow the mode', async ({ page }) => {
  await page.goto('/stats')
  await page.getByRole('button', { name: 'Flops' }).click()
  await expect(page.getByRole('button', { name: 'Flops' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/Your stats appear here|Accuracy by type of hand/)).toBeVisible()
})
