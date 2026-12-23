import { test, expect } from '@playwright/test'

test('Landingpage ist erreichbar', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
})

test('Login funktioniert auch beim direkten Aufruf und Neuladen', async ({
  page,
}) => {
  const response = await page.goto('/login')
  expect(response?.status()).toBe(200)

  await expect(
    page.getByRole('heading', { name: 'Anmelden', exact: true }),
  ).toBeVisible()

  const reloaded = await page.reload()
  expect(reloaded?.status()).toBe(200)

  await expect(
    page.getByRole('heading', { name: 'Anmelden', exact: true }),
  ).toBeVisible()
})

test('Backend antwortet und schützt den Konto-Endpunkt', async ({ request }) => {
  const response = await request.get('/api/auth/me')

  expect(response.status()).toBe(401)
  expect(response.headers()['content-type']).toContain('application/json')
})