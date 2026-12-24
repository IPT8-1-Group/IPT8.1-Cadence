import { test, expect } from '@playwright/test'
import { origin, required } from './support/settings'

test('[PROD-01] Landingpage, Login und direkter Reload sind erreichbar', async ({ page }) => {
  const home = await page.goto('/')
  expect(home?.status()).toBe(200)
  const login = await page.goto('/login')
  expect(login?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Anmelden', exact: true })).toBeVisible()
  const reloaded = await page.reload()
  expect(reloaded?.status()).toBe(200)
  await expect(page.getByRole('heading', { name: 'Anmelden', exact: true })).toBeVisible()
})

test('[PROD-02] Backend antwortet mit JSON und schuetzt Konto-Endpunkt', async ({ request }) => {
  const response = await request.get(`${origin}/api/auth/me`, { maxRedirects: 0 })
  expect(response.status()).toBe(401)
  expect(response.headers()['content-type']).toContain('application/json')
})

test('[PROD-03] Deployment entspricht dem erwarteten Commit', async ({ request }) => {
  const sha = required('CADENCE_PROD_EXPECTED_COMMIT').toLowerCase()
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error('CADENCE_PROD_EXPECTED_COMMIT muss ein vollstaendiger 40-stelliger Commit-SHA sein.')
  await expect.poll(async () => {
    const response = await request.get(`${origin}/deployment.json?check=${Date.now()}`, {
      headers: { 'Cache-Control': 'no-cache' }, maxRedirects: 0,
    })
    if (response.status() !== 200 || !(response.headers()['content-type'] || '').includes('application/json')) return false
    const body = await response.json() as { commit?: string }
    return body.commit?.toLowerCase() === sha
  }, { timeout: 60_000, intervals: [1000, 3000, 5000], message: 'Bereitgestellter Commit stimmt nicht mit dem erwarteten Stand ueberein.' }).toBe(true)
})
