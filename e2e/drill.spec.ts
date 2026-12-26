import { expect, test, type Page } from '@playwright/test'
import data from '../data/starter-charts.json' with { type: 'json' }
import { DRILL } from '../src/config'
import { compileCharts } from '../src/engine/charts'
import { NEW_RATING } from '../src/engine/elo'
import { EMPTY_MEMORY } from '../src/engine/memory'
import { createPicker } from '../src/engine/picker'
import { createRng } from '../src/engine/rng'

const charts = compileCharts(data.spots)
/** The questions the app will ask for a seed, when `right` says which ones are answered correctly. */
const sessionFor = (seed: number, right: (i: number) => boolean = () => true) => {
  const start = { length: DRILL.sessionLength, memory: EMPTY_MEMORY, rating: NEW_RATING }
  const picker = createPicker(charts, createRng(seed), start, DRILL)
  for (let i = 0; i < picker.length; i++) picker.answer(right(i) ? 1 : 0)
  return picker.spots
}

/** No scrolling, nothing cut off, and no seat, bet, pot or card on top of another. */
async function checkDecisionLayout(page: Page) {
  const problems = await page.evaluate(() => {
    const found: string[] = []
    const root = document.documentElement
    if (root.scrollWidth > innerWidth) found.push('scrolls sideways')
    if (root.scrollHeight > innerHeight) found.push('scrolls down')
    const boxes = [
      ...document.querySelectorAll('[data-seat], [data-bet], [data-testid=pot], [data-testid=hero-cards] > *, [data-action]'),
    ].map((el) => ({ name: el.textContent, box: el.getBoundingClientRect() }))
    boxes.forEach((a, i) => {
      if (a.box.left < 0 || a.box.right > innerWidth || a.box.top < 0 || a.box.bottom > innerHeight) found.push(`${a.name} is off screen`)
      for (const b of boxes.slice(i + 1)) {
        if (a.box.left < b.box.right && b.box.left < a.box.right && a.box.top < b.box.bottom && b.box.top < a.box.bottom)
          found.push(`${a.name} overlaps ${b.name}`)
      }
    })
    for (const el of document.querySelectorAll('button')) if (el.getBoundingClientRect().height < 44) found.push(`small target ${el.textContent}`)
    return found
  })
  expect(problems).toEqual([])
}

/** The whole grid is visible without scrolling, at any size. */
async function checkSheetLayout(page: Page) {
  await expect(page.getByTestId('grid').getByRole('img')).toHaveCount(169)
  await page.getByTestId('feedback').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const problems = await page.evaluate(() => {
    const found: string[] = []
    const grid = document.querySelector('[data-testid=grid]')!.getBoundingClientRect()
    const next = [...document.querySelectorAll('[data-testid=feedback] button')].at(-1)!.getBoundingClientRect()
    if (grid.top < 0 || grid.bottom > next.top) found.push('grid is cut off')
    if (next.bottom > innerHeight) found.push('Next is off screen')
    if (document.documentElement.scrollWidth > innerWidth) found.push('scrolls sideways')
    return found
  })
  expect(problems).toEqual([])
}

test.beforeEach(async ({ page }) => {
  expect((await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })).ok()).toBe(true)
})

test('plays a full session with right and wrong answers', async ({ page }) => {
  const seed = 11
  const spots = sessionFor(seed, (i) => i % 3 !== 0)
  await page.goto(`/train?seed=${seed}`)

  let mistakes = 0
  for (const [i, spot] of spots.entries()) {
    await expect(page.locator('header')).toContainText(`${i + 1} of 20`)
    await expect(page.locator('[data-action]')).toHaveCount(spot.legal.length)
    await checkDecisionLayout(page)

    const wrong = i % 3 === 0 ? spot.legal.find((l) => l.action !== spot.correct) : undefined
    await page.locator(`[data-action=${wrong?.action ?? spot.correct}]`).click()
    if (wrong) {
      mistakes++
      const sheet = page.getByTestId('feedback')
      await expect(sheet.getByRole('heading')).toHaveText(new RegExp(`^${spot.correct} was right$`, 'i'))
      await checkSheetLayout(page)
      await page.waitForTimeout(DRILL.nextGuardMs)
      await sheet.getByRole('button').click()
    }
  }
  await expect(page.getByTestId('score')).toContainText(`${20 - mistakes} / 20`)
  await expect(page.getByTestId('rating-change')).toContainText(/^[+−]?\d+rating, \d+ to \d+$/)
  await expect(page.getByTestId('review').getByRole('listitem')).toHaveCount(mistakes)

  // Open one mistake and come back.
  await page.getByTestId('review').getByRole('listitem').first().getByRole('button').click()
  await expect(page.getByTestId('feedback').getByRole('heading')).toHaveText(/ was right$/)
  await checkSheetLayout(page)
  await page.getByRole('button', { name: 'Back to the review' }).click()

  // Replay the mistakes and get them all right.
  const missed = spots.filter((_, i) => i % 3 === 0)
  await page.getByRole('button', { name: `Replay ${mistakes} mistakes` }).click()
  for (const [i, spot] of missed.entries()) {
    await expect(page.locator('header')).toContainText(`${i + 1} of ${mistakes}`)
    await page.locator(`[data-action=${spot.correct}]`).click()
  }
  await expect(page.getByTestId('review')).toContainText('No mistakes this time.')
  await expect(page.getByTestId('rating-change')).toHaveCount(0)
  await page.getByRole('button', { name: 'Train again' }).click()
  await expect(page.locator('header')).toContainText('1 of 20')
})

test('a tap after a right answer stops the clock and explains', async ({ page }) => {
  const [first] = sessionFor(5)
  await page.goto('/train?seed=5')
  await page.locator(`[data-action=${first!.correct}]`).click()
  await page.getByTestId('hero-cards').click()
  await expect(page.getByTestId('feedback').getByRole('heading')).toHaveText(/ is right$/)
  await page.waitForTimeout(DRILL.rightMs + 300)
  await expect(page.locator('header')).toContainText('1 of 20')
})

test('Next ignores a fast second tap', async ({ page }) => {
  const [first] = sessionFor(5)
  await page.goto('/train?seed=5')
  await page.locator(`[data-action=${first!.legal.find((l) => l.action !== first!.correct)!.action}]`).click()
  await page.getByRole('button', { name: 'Next' }).dispatchEvent('click')
  await expect(page.getByTestId('feedback')).toBeVisible()
  await page.waitForTimeout(DRILL.nextGuardMs)
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.locator('header')).toContainText('2 of 20')
})

test('works from the keyboard', async ({ page }) => {
  const spots = sessionFor(8, (i) => i > 0)
  await page.goto('/train?seed=8')
  await expect(page.locator('header')).toContainText('1 of 20')
  const keyFor = (action: string) => (action === 'check' ? 'c' : action[0]!)
  await page.keyboard.press(keyFor(spots[0]!.legal.find((l) => l.action !== spots[0]!.correct)!.action))
  await expect(page.getByTestId('feedback')).toBeVisible()
  await page.waitForTimeout(DRILL.nextGuardMs + 50)
  await page.keyboard.press(' ')
  await expect(page.locator('header')).toContainText('2 of 20')
  await page.keyboard.press(keyFor(spots[1]!.correct))
  await expect(page.locator('p[aria-live]')).toContainText('Right.')
  await page.keyboard.press(' ')
  await expect(page.locator('header')).toContainText('3 of 20')
})

test('closing ends the session, and home starts one', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', /noindex/)
  await page.getByTestId('train').click()
  await page.getByRole('button', { name: 'End session' }).click()
  await expect(page).toHaveURL('/')
  await page.getByTestId('train').click()
  await page.locator('[data-action=raise], [data-action=call]').first().click()
  await page.getByRole('button', { name: 'End session' }).click()
  await expect(page.getByTestId('score')).toContainText('/ 1')
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByTestId('rating')).toHaveText(/^\d{3,4}$/)
})
