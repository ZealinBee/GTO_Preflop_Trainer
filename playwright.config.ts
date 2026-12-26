import { defineConfig } from '@playwright/test'

const port = 3217
/** Settings change what every session does, so those tests get a server and a database of their own. */
const settingsPort = 3218
const env = {
  DATABASE_URL: 'pglite:memory',
  APP_PASSCODE: 'test-passcode',
  SESSION_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
  INSECURE_COOKIE: '1',
}
const phone = (width: number, height: number) => ({
  name: `${width}x${height}`,
  testIgnore: 'settings.spec.ts',
  use: { viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
})

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, browserName: 'chromium' },
  webServer: [
    { command: `npx next build && npx next start -p ${port}`, url: `http://localhost:${port}/unlock`, timeout: 180_000, env },
    {
      // Waits for the first server, which means the build is finished.
      command: `until curl -so /dev/null localhost:${port}/unlock; do sleep 1; done; npx next start -p ${settingsPort}`,
      url: `http://localhost:${settingsPort}/unlock`,
      timeout: 200_000,
      env,
    },
  ],
  projects: [
    phone(390, 844), // installed to the home screen
    phone(390, 664), // the same phone in a browser tab
    phone(360, 560), // smallest supported
    {
      name: 'settings',
      testMatch: 'settings.spec.ts',
      use: { ...phone(390, 664).use, baseURL: `http://localhost:${settingsPort}` },
    },
    { name: 'desktop', testIgnore: 'settings.spec.ts', use: { viewport: { width: 1280, height: 800 } } },
  ],
})
