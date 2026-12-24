import { defineConfig } from '@playwright/test'
import { origin } from './e2e-production/support/settings'

export default defineConfig({
  testDir: './e2e-production',
  testMatch: '**/*.spec.ts',
  testIgnore: '**/checks/**',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['./e2e-production/support/safe-reporter.ts']],
  outputDir: 'test-results-production',
  use: {
    baseURL: origin,
    browserName: 'chromium',
    viewport: { width: 1440, height: 1000 },
    headless: true,
    timezoneId: 'Europe/Zurich',
    ignoreHTTPSErrors: false,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    serviceWorkers: 'block',
  },
  // No webServer/globalSetup: this suite only talks to the deployed application.
})
