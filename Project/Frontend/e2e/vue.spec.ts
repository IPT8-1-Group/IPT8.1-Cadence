import { test, expect } from '@playwright/test'

test('öffnet die Login-Seite', async ({ page }) => {
  await page.goto('/login')
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible()
})

test('leitet ohne Anmeldung vom Dashboard zum Login weiter', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/login/)
})
