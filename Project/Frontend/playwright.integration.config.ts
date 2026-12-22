import { defineConfig, devices } from '@playwright/test'

for (const key of ['CADENCE_E2E_FULL_STACK', 'CADENCE_E2E_API_URL', 'CADENCE_E2E_FRONTEND_URL',
  'CADENCE_E2E_MAILPIT_URL', 'CADENCE_E2E_ADMIN_EMAIL', 'CADENCE_E2E_ADMIN_PASSWORD',
  'CADENCE_E2E_USER_EMAIL', 'CADENCE_E2E_USER_PASSWORD']) {
  if (!process.env[key]) throw new Error(`${key} fehlt. Starte node scripts/run-integration.mjs.`)
}

export default defineConfig({
  testDir: './e2e/integration',
  // Bestehende echte Persistenztests laufen ebenfalls. Mock-basierte cadence.spec.ts nicht.
  testMatch: ['**/persistence.spec.ts', '**/workflows.spec.ts'],
  globalSetup: './e2e/integration/support/setup.ts',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-integration', open: 'never' }]],
  outputDir: 'test-results-integration',
  use: {
    baseURL: process.env.CADENCE_E2E_FRONTEND_URL,
    timezoneId: 'Europe/Zurich',
    headless: true,
    // Mail-Link und Sitzungstoken nicht in Trace-Archiven ablegen.
    trace: 'off', screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
    url: process.env.CADENCE_E2E_FRONTEND_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { VITE_API_URL: process.env.CADENCE_E2E_API_URL! },
  },
})
