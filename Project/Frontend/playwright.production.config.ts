import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e-production',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  workers: 1,
  retries: 0,
  forbidOnly: true,
  reporter: 'list',

  use: {
    baseURL: 'https://cadence.bbzwinf.ch',
    browserName: 'chromium',
    headless: true,
    timezoneId: 'Europe/Zurich',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
})