import { defineConfig, devices } from '@playwright/test'

const ONCE = /@once/

/**
 * End-to-end tests run against a production build, so the service worker, the manifest and the
 * real asset URLs are all exercised rather than the dev server's approximations.
 *
 * A test tagged `@once` checks something the screen has no bearing on -- saving, statistics, the
 * clock, what a key does -- and runs on the desktop alone. Leave the tag off anything that
 * depends on where things are, how big they are, or touch.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-portrait', grepInvert: ONCE, use: { ...devices['Pixel 7'] } },
    {
      name: 'mobile-landscape',
      grepInvert: ONCE,
      use: { ...devices['Pixel 7 landscape'] },
    },
  ],
  webServer: {
    command: 'npm run build && npx vite preview --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
})
