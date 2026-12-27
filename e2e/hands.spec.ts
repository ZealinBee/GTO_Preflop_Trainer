import { expect, test } from '@playwright/test'
import data from '../data/starter-charts.json' with { type: 'json' }
import { DRILL, HANDS } from '../src/config'
import { compileCharts } from '../src/engine/charts'
import { createDealer } from '../src/engine/hands'
import { compileProfiles } from '../src/engine/profiles'
import { createRng } from '../src/engine/rng'

const charts = compileCharts(data.spots, data.overrides)
const profiles = compileProfiles(data.profiles)
const dealt = (seed: number) => {
  const dealer = createDealer(charts, profiles, createRng(seed), DRILL.sessionLength, HANDS)
  for (let i = 0; i < dealer.length; i++) dealer.answer(1)
  return dealer.spots
}
/** The first seed whose session has what a test needs. */
const seedWhere = (test: (spots: ReturnType<typeof dealt>) => boolean) => {
  for (let seed = 1; seed < 5000; seed++) if (test(dealt(seed))) return seed
  throw new Error('No such session')
}

test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)
})

test('plays a full session of hands', async ({ page }) => {
  test.setTimeout(120_000)
  const sent: { handId: string | null; mode: string; villainProfile: string | null; chartId: string }[] = []
  page.on('request', (r) => {
    if (r.url().endsWith('/api/sync')) sent.push(...(r.postDataJSON() as { decisions: typeof sent }).decisions)
  })

  // A session with an adjusted answer and a hand of at least two decisions.
  const seed = seedWhere((s) => s.some((x) => x.chartId.includes('@')) && s.some((x) => !x.part!.ending))
  const spots = dealt(seed)
  await page.goto(`/train?seed=${seed}&mode=hands`)

  let mistakes = 0
  for (const [i, spot] of spots.entries()) {
    const buttons = page.locator('[data-action]')
    await expect(page.locator('header')).toContainText(`${i + 1} of 20`, { timeout: 8_000 })
    await expect(buttons).toHaveCount(spot.legal.length)
    // Each seat still in says what kind of player it is.
    for (const [position, profile] of Object.entries(spot.profiles!)) {
      const seat = page.locator(`[data-seat=${position}]`)
      const state = spot.table.seats[position as keyof typeof spot.table.seats]
      await expect(seat).toContainText(position === spot.lineup.hero ? 'You' : state.folded ? 'Folded' : profiles[profile].label)
    }

    const wrong = i % 4 === 1 ? spot.legal.find((l) => l.action !== spot.correct) : undefined
    await page.locator(`[data-action=${wrong?.action ?? spot.correct}]`).click()
    if (wrong) {
      mistakes++
      const sheet = page.getByTestId('feedback')
      await expect(sheet.getByRole('heading')).toHaveText(new RegExp(`^${spot.correct} was right$`, 'i'))
      if (spot.chartId.includes('@')) await expect(sheet).toContainText(charts.byId(spot.chartId).reason!)
      await page.waitForTimeout(DRILL.nextGuardMs + 30)
      await sheet.getByRole('button').click()
    }
    // Every hand ends with its result and a button, except where the sheet has already explained a fold.
    const { ending } = spot.part!
    if (ending && !(wrong && spot.correct === 'fold')) {
      await expect(page.locator('p[aria-live]')).toContainText(spot.correct === 'fold' ? 'Right.' : ending.text)
      const next = page.getByRole('button', { name: i === 19 ? 'Finish' : 'Next hand' })
      await expect(next).toBeVisible()
      await page.waitForTimeout(DRILL.nextGuardMs + 30)
      await next.click()
    }
  }
  await expect(page.getByTestId('score')).toContainText(`${20 - mistakes} / 20`)

  await expect.poll(() => new Set(sent.map((d) => JSON.stringify(d))).size, { timeout: 15_000 }).toBe(20)
  expect(sent.every((d) => d.mode === 'hands' && d.handId)).toBe(true)
  expect(new Set(sent.map((d) => d.handId)).size).toBe(new Set(spots.map((s) => s.part!.hand)).size)
})

test('after a mistake the hand goes on with the right move', async ({ page }) => {
  // Hero's first decision is a raise that gets 3-bet.
  const seed = seedWhere(([a, b]) => a!.correct === 'raise' && b!.part!.hand === a!.part!.hand)
  const [first, second] = dealt(seed)
  await page.goto(`/train?seed=${seed}&mode=hands`)
  await page.locator('[data-action=fold]').click()
  const sheet = page.getByTestId('feedback')
  await expect(sheet.getByRole('button')).toHaveText('Continue the hand')
  await page.waitForTimeout(DRILL.nextGuardMs + 30)
  await sheet.getByRole('button').click()
  await expect(page.locator('header')).toContainText('2 of 20')
  await expect(page.locator('[data-action]')).toHaveCount(second!.legal.length)
  const hero = first!.lineup.hero
  await expect(page.locator(`[data-bet=${hero}]`)).toHaveText(`${second!.table.seats[hero].committed}bb`)
})

test('a finished hand waits, and nothing moves when its button appears', async ({ page }) => {
  // A fold, then a raise that ends the hand.
  const seed = seedWhere(([a, b]) => a!.correct === 'fold' && b!.correct === 'raise' && !!b!.part!.ending)
  const [, second] = dealt(seed)
  await page.goto(`/train?seed=${seed}&mode=hands`)
  const line = page.locator('p[aria-live]')
  const next = page.getByRole('button', { name: 'Next hand' })

  await page.locator('[data-action=fold]').click()
  const before = await line.boundingBox()
  await expect(next).toBeVisible()
  expect(await line.boundingBox()).toEqual(before)
  await page.waitForTimeout(3_000)
  await expect(page.locator('header')).toContainText('1 of 20')
  await expect(line).toContainText('Right.')
  // The explanation is still one tap away.
  await page.getByTestId('table').click()
  const sheet = page.getByTestId('feedback')
  await expect(sheet.getByRole('heading')).toHaveText('Fold is right')
  await page.waitForTimeout(DRILL.nextGuardMs + 30)
  await sheet.getByRole('button', { name: 'Next hand' }).click()

  await expect(page.locator('header')).toContainText('2 of 20')
  await expect(page.locator('[data-action]')).toHaveCount(second!.legal.length)
  await page.locator('[data-action=raise]').click()
  await expect(line).toHaveText(second!.part!.ending!.text)
  // Tapping the table neither moves on nor hides the result.
  await page.getByTestId('table').click()
  await page.waitForTimeout(3_000)
  await expect(line).toHaveText(second!.part!.ending!.text)
  await expect(page.locator('header')).toContainText('2 of 20')
  await page.keyboard.press('Space')
  await expect(page.locator('header')).toContainText('3 of 20')
})

test('Home remembers the mode, and Stats and Charts follow', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Spots rating')
  await page.getByRole('button', { name: 'Full hands' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Full hands rating')
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Full hands rating')
  await page.getByTestId('train').click()
  await expect(page.locator('[data-action]').first()).toBeVisible({ timeout: 5_000 })
  await page.getByRole('button', { name: 'End session' }).click()

  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('button', { name: 'Full hands' })).toHaveAttribute('aria-pressed', 'true')

  await page.goto('/charts?chart=facing_4bet@nit')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Against a 4-bet from a nit')
  await expect(page.getByText("dead money doesn't rescue QQ or AK")).toBeVisible()
  await page.getByRole('group', { name: 'Type of opponent' }).getByRole('button', { name: 'Regular' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Against a 4-bet')
})
