import { expect, test } from '@playwright/test'

test('nothing opens without the cookie', async ({ page, request }) => {
  for (const path of ['/', '/train', '/stats', '/charts', '/settings', '/nowhere']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(307)
    expect(response.headers().location).toBe('/unlock')
  }
  const sync = await request.post('/api/sync', { data: { sessions: [], decisions: [] } })
  expect(sync.status()).toBe(401)
  expect(await sync.json()).toEqual({ error: 'locked' })

  expect((await request.get('/api/stats?mode=spots')).status()).toBe(401)
  expect((await request.get('/api/export')).status()).toBe(401)
  expect((await request.patch('/api/settings', { data: { sessionLength: 10 } })).status()).toBe(401)
  expect((await request.get('/api/chart-sets')).status()).toBe(401)
  expect((await request.post('/api/chart-sets', { data: '{}' })).status()).toBe(401)
  const set = '/api/chart-sets/00000000-0000-4000-8000-000000000000'
  expect((await request.get(set)).status()).toBe(401)
  expect((await request.delete(set)).status()).toBe(401)

  await page.goto('/train')
  await expect(page).toHaveURL('/unlock')
})

test('a made-up cookie does not work', async ({ request }) => {
  const expires = Date.now() + 1e9
  for (const value of ['1', `${expires}.`, `${expires}.abc`, `.${'a'.repeat(43)}`]) {
    const response = await request.post('/api/sync', {
      data: { sessions: [], decisions: [] },
      headers: { cookie: `preflop_session=${value}` },
    })
    expect(response.status(), value).toBe(401)
  }
})

test('the passcode unlocks the app for a year', async ({ page, context }, info) => {
  // Its own address, so the wrong tries here do not lock out the other tests.
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `unlock-${info.project.name}` })
  await page.goto('/unlock')
  await page.getByLabel('Passcode').fill('nope')
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page.locator('#problem')).toHaveText('That passcode is not right.')
  await page.getByLabel('Passcode').fill('test-passcode')
  await page.getByRole('button', { name: 'Unlock' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByTestId('rating')).toHaveText(/^\d{3,4}$/)

  const cookie = (await context.cookies()).find((c) => c.name === 'preflop_session')!
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' })
  expect(cookie.expires * 1000).toBeGreaterThan(Date.now() + 360 * 24 * 3600 * 1000)
  await page.goto('/unlock')
  await expect(page).toHaveURL('/')
})

test('too many wrong tries have to wait', async ({ page, context }, info) => {
  await context.setExtraHTTPHeaders({ 'x-forwarded-for': `guess-${info.project.name}` })
  await page.goto('/unlock')
  for (let i = 0; i < 6; i++) {
    await page.getByLabel('Passcode').fill(`guess ${i}`)
    const reply = page.waitForResponse('**/api/unlock')
    await page.getByRole('button', { name: 'Unlock' }).click()
    expect((await reply).status()).toBe(i < 5 ? 401 : 429)
  }
  await expect(page.locator('#problem')).toHaveText('Too many tries. Wait 15 minutes, then try again.')
})

test('bad input is refused, not crashed on', async ({ page, request }) => {
  expect((await request.post('/api/unlock', { data: 'nonsense' })).status()).toBe(400)
  await page.request.post('/api/unlock', { data: { passcode: 'test-passcode' } })
  expect((await page.request.post('/api/sync', { data: { sessions: 5 } })).status()).toBe(400)
})
