import { expect, test, type Page } from '@playwright/test'

const unlock = async (page: Page) =>
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)

const queued = (page: Page) =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('preflop.queue.decision.')).length)

/** Answers whatever is on screen with its first button. */
async function answerOne(page: Page, number: number) {
  await expect(page.locator('header')).toContainText(`${number} of 20`)
  await page.locator('[data-action]').first().click()
  const next = page.getByTestId('feedback').getByRole('button')
  const moved = page.locator('header', { hasText: `${number + 1} of 20` }).or(page.getByTestId('review'))
  await expect(next.or(moved).first()).toBeVisible()
  if (await next.isVisible()) {
    await page.waitForTimeout(320)
    await next.click()
  }
}

test('loses nothing when the connection drops midway', async ({ page, context }) => {
  test.setTimeout(60_000)
  await unlock(page)
  const saved = new Set<string>()
  const sent = new Set<string>()
  page.on('response', async (response) => {
    if (!response.url().endsWith('/api/sync') || !response.ok()) return
    const batch = response.request().postDataJSON() as { decisions: { id: string }[] }
    const reply = (await response.json()) as { saved: string[] }
    for (const { id } of batch.decisions) {
      sent.add(id)
      if (reply.saved.includes(id)) saved.add(id)
    }
  })

  await page.goto('/')
  await page.getByRole('link', { name: 'Train' }).click()
  for (let i = 1; i <= 8; i++) await answerOne(page, i)
  await context.setOffline(true)
  for (let i = 9; i <= 20; i++) await answerOne(page, i)

  await expect(page.getByTestId('score')).toContainText('/ 20')
  await expect(page.getByRole('status')).toContainText('saved on this phone, waiting to sync')
  expect(await queued(page)).toBeGreaterThanOrEqual(12)

  // Home and a new session both open with no connection.
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page.getByTestId('rating')).toHaveText(/^\d{3,4}$/)
  await page.getByRole('link', { name: 'Train' }).click()
  await expect(page.locator('header')).toContainText('1 of 20')
  await page.getByRole('button', { name: 'End session' }).click()

  await context.setOffline(false)
  await expect.poll(() => queued(page), { timeout: 15_000 }).toBe(0)
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(saved.size).toBe(20)
  expect(sent.size).toBe(20)
})

test('answers survive closing the page before they are sent', async ({ page, context }) => {
  await unlock(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Train' }).click()
  await context.setOffline(true)
  await answerOne(page, 1)
  await answerOne(page, 2)
  expect(await queued(page)).toBe(2)
  await context.setOffline(false)
  await page.goto('/')
  await expect.poll(() => queued(page), { timeout: 15_000 }).toBe(0)
})

test('the back gesture returns from a session to Home', async ({ page }) => {
  await unlock(page)
  await page.goto('/')
  await page.getByRole('link', { name: 'Train' }).click()
  await expect(page.locator('header')).toContainText('1 of 20')
  await page.goBack()
  await expect(page.getByTestId('rating')).toBeVisible()
})
