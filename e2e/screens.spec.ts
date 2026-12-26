import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)
})

const noSidewaysScroll = (page: import('@playwright/test').Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)

test('charts can be browsed by scenario, position and hand', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Charts' }).click()
  await expect(page).toHaveURL('/charts')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('UTG, first in')
  await expect(page.getByText('Raise to 2.5bb with 16.6% of hands')).toBeVisible()

  await page.getByRole('button', { name: 'Facing an open' }).click()
  const mine = page.getByRole('group', { name: 'Your position' })
  await mine.getByRole('button', { name: 'BB' }).click()
  await page.getByRole('group', { name: 'Their position' }).getByRole('button', { name: 'BTN' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Big blind against a button open')
  await expect(page.getByText('Raise 7.8%')).toBeVisible()
  await expect(page.getByText('Call 32.1%')).toBeVisible()

  // A9o sits in the first column, sixth row.
  const line = page.locator('p[aria-live]')
  const grid = page.getByTestId('grid')
  await grid.scrollIntoViewIfNeeded()
  const box = (await grid.boundingBox())!
  await page.mouse.click(box.x + box.width / 26, box.y + (box.height * 5.5) / 13)
  await expect(line).toHaveText('A9oCall')
  await grid.press('ArrowUp')
  await expect(line).toHaveText('AToCall')
  await page.mouse.move(box.x + 5, box.y + 5)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 5, box.y + 5, { steps: 5 })
  await page.mouse.up()
  await expect(line).toHaveText('A2sCall')

  // One chart covers every seat here, so there is nothing to choose.
  await page.getByRole('button', { name: 'Facing a 4-bet' }).click()
  await expect(mine).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Against a 4-bet')
  expect(await noSidewaysScroll(page)).toBe(true)
})

test('a chart link opens that chart', async ({ page }) => {
  await page.goto('/charts?chart=late_vs_blind_3bet')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cutoff or button against a blind 3-bet')
  await expect(page.getByRole('button', { name: 'Facing a 3-bet' })).toBeInViewport()
})

test('stats and weakest areas follow from answers', async ({ page }) => {
  // Twenty misses in a row is as weak as a skill can be, so other tests on this database cannot outrank it.
  // Dated an hour ahead, so answers those tests give meanwhile are older and cannot dilute it.
  const sessionId = crypto.randomUUID()
  const decisions = Array.from({ length: 20 }, (_, i) => (i % 2 ? 'A9o' : 'A8o')).map((handClass, i) => ({
    id: crypto.randomUUID(), sessionId, handId: null, createdAt: new Date(Date.now() + 3_600_000 + i).toISOString(), mode: 'spots',
    chartSet: 'draft-1', chartId: 'BB_vs_UTG_open', handClass, heroPosition: 'BB', villainPosition: 'UTG', villainProfile: 'regular',
    chosenAction: 'call', correctAction: 'fold', credit: 0, distance: 1, difficulty: 1600, responseMs: 900, isReplay: false,
  }))
  const session = { id: sessionId, mode: 'spots', startedAt: new Date().toISOString(), endedAt: null }
  expect((await page.request.post('/api/sync', { data: { sessions: [session], decisions } })).ok()).toBe(true)

  await page.goto('/')
  const weak = page.getByTestId('weakest').getByRole('link', { name: 'Big blind against a UTG open Offsuit aces' })
  await expect(weak).toBeVisible()
  expect(await noSidewaysScroll(page)).toBe(true)
  await weak.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Big blind against a UTG open')

  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('heading', { name: 'Accuracy by scenario' })).toBeVisible()
  await expect(page.getByRole('link', { name: /^A9o Big blind against a UTG open missed \d+ of \d+$/ })).toBeVisible()
  expect(await noSidewaysScroll(page)).toBe(true)
  await page.goBack()
  await expect(page).toHaveURL(/\/charts/)
})

test('stats say so when there is no connection, and recover', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByTestId('rating')).toHaveText(/\d/)
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByText('Your stats could not be loaded.')).toBeVisible()
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('could not be loaded')).toHaveCount(0)
})
