import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e-production/checks',
  workers: 1,
  retries: 0,
  reporter: 'list',
  // Only in-memory helpers/mocked requests; no browser and no production URLs fetched.
})
