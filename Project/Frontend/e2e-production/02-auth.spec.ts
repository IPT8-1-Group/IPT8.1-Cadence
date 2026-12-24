import { test, expect } from './support/fixtures'
import { browserLogin, call, enter, raw, revoke, type Session } from './support/api'

test('[PROD-04] Testbenutzer meldet sich im Browser an und ab', async ({ page, accounts }) => {
  let session: Session | undefined
  try {
    session = await browserLogin(page, 'USER')
    const me = await call<{ user: { id: number } }>(accounts.request, 'GET', '/auth/me', session)
    expect(me.user.id).toBe(accounts.user.user.id)
    await expect(page.getByRole('button', { name: 'Abmelden', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => sessionStorage.getItem('cadence.jwt') === null)).toBe(true)
    const oldSession = await raw(accounts.request, 'GET', '/auth/me', session)
    expect(oldSession.status(), 'Abmeldung muss auch die Serversitzung beenden.').toBe(401)
  } finally { if (session) await revoke(accounts.request, session) }
})

test('[PROD-05] Reload erhaelt Sitzung; Logout sperrt geschuetzte Seiten und alten Token', async ({ page, accounts }) => {
  let session: Session | undefined
  try {
    session = await browserLogin(page, 'USER')
    await page.goto('/modules')
    await page.reload()
    await expect(page).toHaveURL(/\/modules$/)
    await expect(page.getByRole('heading', { name: 'Module verwalten', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Abmelden', exact: true }).click()
    await expect(page).toHaveURL(/\/login$/)
    await page.goto('/modules')
    await expect(page).toHaveURL(/\/login$/)
    expect((await raw(accounts.request, 'GET', '/auth/me', session)).status(),
      'Auch nach Reload muss Logout die alte Serversitzung widerrufen.').toBe(401)
  } finally { if (session) await revoke(accounts.request, session) }
})

test('[PROD-06] Benutzer bleibt aus Adminbereich ausgeschlossen; Testadmin hat Zugriff', async ({ page, accounts }) => {
  await enter(page, accounts.user, '/users')
  await expect(page).toHaveURL(/\/dashboard$/)
  expect((await raw(accounts.request, 'GET', '/admin/users', accounts.user)).status()).toBe(403)
  expect((await raw(accounts.request, 'GET', '/admin/access-requests', accounts.user)).status()).toBe(403)
  // Same sessionStorage key deliberately replaced by a real, separately authenticated admin session.
  await enter(page, accounts.admin, '/users')
  await expect(page).toHaveURL(/\/users$/)
  await expect(page.getByRole('button', { name: 'Benutzer erstellen', exact: true })).toBeVisible()
  const users = await call<unknown[]>(accounts.request, 'GET', '/admin/users', accounts.admin)
  expect(Array.isArray(users)).toBe(true)
  await page.goto('/registrationrequest')
  await expect(page).toHaveURL(/\/registrationrequest$/)
  const requests = await call<unknown[]>(accounts.request, 'GET', '/admin/access-requests', accounts.admin)
  expect(Array.isArray(requests)).toBe(true)
})
