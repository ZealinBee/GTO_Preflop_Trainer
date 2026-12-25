import { defineConfig } from '@playwright/test'

const port = 3217
const phone = (width: number, height: number) => ({
  name: `${width}x${height}`,
  use: { viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
})

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  use: { baseURL: `http://localhost:${port}`, browserName: 'chromium' },
  webServer: {
    command: `npx next build && npx next start -p ${port}`,
    url: `http://localhost:${port}/unlock`,
    timeout: 180_000,
    env: {
      DATABASE_URL: 'pglite:memory',
      APP_PASSCODE: 'test-passcode',
      SESSION_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
      INSECURE_COOKIE: '1',
    },
  },
  projects: [
    phone(390, 844), // installed to the home screen
    phone(390, 664), // the same phone in a browser tab
    phone(360, 560), // smallest supported
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
  ],
})
