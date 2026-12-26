import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { DRILL } from '../src/config'

// Each test builds on the settings the one before left behind.
test.describe.configure({ mode: 'serial' })
test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)
})

const set = {
  name: 'Mixed button',
  stackBb: 100,
  spots: [
    {
      id: 'rfi_BTN', node: 'unopened', hero: ['BTN'], villain: [], raiseTo: 2.5,
      // Every hand hero can be asked about is mixed, so each action's grade is known: raise best, fold acceptable.
      hands: Object.fromEntries(['K9o', 'K8o', 'Q9o', 'J9o', 'T9o', '98o', 'K5s', 'Q6s', 'J7s', '86s', '75s', '64s'].map((h) => [h, { raise: 0.6, fold: 0.4 }])),
    },
  ],
}
const choose = (page: Page, content: unknown) =>
  page.getByLabel('Solver set file').setInputFiles({ name: 'set.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(content)) })

const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)

test('session length, starting rating and the review mark are kept', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByText('Draft charts, not yet reviewed')).toBeVisible()
  await page.getByRole('link', { name: 'Settings' }).click()

  await page.getByRole('button', { name: 'Mark reviewed' }).click()
  await expect(page.getByRole('heading', { name: 'Charts reviewed' })).toBeVisible()
  await page.getByRole('group', { name: 'Decisions in a session' }).getByRole('button', { name: '10' }).click()
  await expect(page.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('textbox', { name: 'Starting rating' }).fill('99')
  await expect(page.getByText('Use a whole number from 400 to 2400.')).toBeVisible()
  await page.getByRole('textbox', { name: 'Starting rating' }).fill('1200')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled()
  expect(await fits(page)).toBe(true)

  await page.reload()
  await page.getByRole('link', { name: 'Train' }).click()
  await expect(page.getByTestId('rating')).toHaveText('1200')
  await expect(page.getByText('Draft charts')).toHaveCount(0)
  await page.getByTestId('train').click()
  await expect(page.locator('header')).toContainText('1 of 10')
})

test('a bad solver set says what is wrong and imports nothing', async ({ page }) => {
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: 'Solver set', exact: true })).toBeDisabled()
  await expect(page.getByText('Import a solver set to use this mode.')).toBeVisible()
  const bad = structuredClone(set) as { spots: { hands: Record<string, object> }[] }
  bad.spots[0]!.hands.K7o = { raise: 0.4, fold: 0.5 }
  await choose(page, bad)
  const problems = page.getByTestId('import-problems')
  await expect(problems).toContainText('1 problem. Nothing was imported.')
  await expect(problems).toContainText('rfi_BTN, K7o: frequencies add up to 0.9 instead of 1')
  await expect(page.getByRole('button', { name: 'Solver set', exact: true })).toBeDisabled()
})

test('solver mode grades by frequency, even offline', async ({ page, context }) => {
  await page.goto('/settings')
  await choose(page, set)
  await expect(page.getByText('1 spot, chosen')).toBeVisible()
  await expect(page.getByTestId('import-problems')).toHaveCount(0)
  await page.getByRole('button', { name: 'Solver set', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Solver set', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => page.evaluate(() => localStorage.getItem('preflop.solver') !== null)).toBe(true)

  await page.getByRole('link', { name: 'Train' }).click()
  await expect(page.getByText('Graded by Mixed button')).toBeVisible()
  await context.setOffline(true)
  await page.getByTestId('train').click()
  const line = page.locator('p[aria-live]')
  let acceptable = 0
  let mistakes = 0
  for (let i = 1; i <= 10; i++) {
    await expect(page.locator('header')).toContainText(`${i} of 10`)
    await expect(line).toContainText('You are on the button.')
    // Calling is never in the set, so it is always a mistake.
    if (i === 3) {
      await page.locator('[data-action=call]').click()
      mistakes++
      await page.waitForTimeout(DRILL.nextGuardMs + DRILL.revealMs + 50)
      await page.getByTestId('feedback').getByRole('button').click()
      continue
    }
    await page.locator('[data-action=fold]').click()
    await expect(line).toHaveText(/^(Acceptable\. Raise is more common here\.|Right\. )/)
    if ((await line.innerText()).startsWith('Acceptable')) {
      if (acceptable++ === 0) {
        await page.getByTestId('hero-cards').click()
        const sheet = page.getByTestId('feedback')
        await expect(sheet.getByRole('heading')).toHaveText('Acceptable')
        await expect(sheet).toContainText('You folded. Raise is more common.')
        await expect(sheet).toContainText('Raise 60%, fold 40%.')
        await page.waitForTimeout(DRILL.nextGuardMs)
        await sheet.getByRole('button').click()
      }
    }
  }
  expect(acceptable).toBeGreaterThan(0)
  await expect(page.getByTestId('score')).toContainText(`${10 - mistakes} / 10`)
  await expect(page.getByTestId('score')).toContainText(`${acceptable} only acceptable`)
  await context.setOffline(false)
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('preflop.queue')).length), { timeout: 15_000 }).toBe(0)
})

test('Charts and Stats follow the solver set, and Full hands does not', async ({ page }) => {
  await page.goto('/charts')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Button, first in')
  await expect(page.getByRole('group', { name: 'Scenario' }).getByRole('button')).toHaveCount(1)
  await page.getByRole('button', { name: 'Simplified' }).click()
  await expect(page.getByRole('group', { name: 'Scenario' }).getByRole('button')).toHaveCount(8)

  await page.goto('/stats')
  await expect(page.getByText('From your last 10 answers graded by Mixed button')).toBeVisible()
  await page.goto('/train?mode=hands')
  await expect(page.locator('header')).toContainText('1 of 10')
  await expect(page.locator('[data-seat]')).toHaveCount(6)
})

test('everything can be exported', async ({ page }) => {
  await page.goto('/settings')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export everything as JSON' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^preflop-trainer-\d{4}-\d\d-\d\d\.json$/)
  const saved = JSON.parse(await readFile(await file.path(), 'utf8'))
  expect(saved.decisions).toHaveLength(10)
  expect(saved.decisions[0].chartSet).toMatch(/^solver:/)
  expect(saved.chartSets[0].name).toBe('Mixed button')
  expect(saved.settings).toMatchObject({ chartMode: 'solver', sessionLength: 10, startElo: 1200 })
})

test('deleting the set in use goes back to the simplified charts', async ({ page }) => {
  await page.goto('/settings')
  await page.getByRole('button', { name: 'Delete Mixed button' }).click()
  await page.getByRole('button', { name: 'Keep' }).click()
  await page.getByRole('button', { name: 'Delete Mixed button' }).click()
  await page.getByRole('button', { name: 'Delete it' }).click()
  await expect(page.getByText('Import a solver set to use this mode.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Simplified charts' })).toHaveAttribute('aria-pressed', 'true')
})

test('settings that cannot be saved say so', async ({ page, context }) => {
  await page.goto('/settings')
  await expect(page.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true')
  await context.setOffline(true)
  await page.getByRole('button', { name: '40' }).click()
  await expect(page.getByText('That could not be saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: '10' })).toHaveAttribute('aria-pressed', 'true')
})
