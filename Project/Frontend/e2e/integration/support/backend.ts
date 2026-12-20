import { randomUUID } from 'node:crypto'
import { expect, test as base, type APIRequestContext, type Page, type Response } from '@playwright/test'

export const api = (process.env.CADENCE_E2E_API_URL ?? '').replace(/\/+$/, '').replace(/\/api$/, '') + '/api'
export const unique = () => randomUUID().replaceAll('-', '').slice(0, 16)
export const initialPassword = 'Integration123!'
export const credentials = (role: 'ADMIN' | 'USER') => ({
  email: process.env[`CADENCE_E2E_${role}_EMAIL`]!,
  password: process.env[`CADENCE_E2E_${role}_PASSWORD`]!,
})

export async function call<T>(request: APIRequestContext, method: string, path: string,
  token?: string, data?: unknown, status = 200): Promise<T> {
  const response = await request.fetch(`${api}${path}`, {
    method, data, headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  // Keine Antwortinhalte mit Passwort-Link oder JWT in Fehlermeldungen ausgeben.
  expect(response.status(), `${method} ${path.split('?')[0]}: HTTP ${response.status()}`).toBe(status)
  return status === 204 ? undefined as T : await response.json() as T
}

export async function loginToken(request: APIRequestContext, role: 'ADMIN' | 'USER') {
  const result = await call<{ token: string }>(request, 'POST', '/auth/login', undefined, credentials(role))
  expect(Boolean(result.token)).toBe(true)
  return result.token
}

export async function enter(page: Page, token: string, path: string) {
  await page.goto('/login')
  await page.evaluate(value => sessionStorage.setItem('cadence.jwt', value), token)
  await page.goto(path)
}

export function responseFor(page: Page, method: string, path: string) {
  return page.waitForResponse(response => response.request().method() === method &&
    new URL(response.url()).pathname === `/api${path}`)
}

export async function browserLogin(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.locator('#email').fill(email)
  await page.locator('#password').fill(password)
  const pending = responseFor(page, 'POST', '/auth/login')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  const response = await pending
  expect(response.status()).toBe(200)
  await expect(page).toHaveURL(/\/dashboard$/)
  const token = await page.evaluate(() => sessionStorage.getItem('cadence.jwt'))
  expect(Boolean(token)).toBe(true)
  return token!
}

export async function browserStatus(response: Response, status: number) {
  expect(response.status(), `${response.request().method()} ${new URL(response.url()).pathname}`).toBe(status)
}

type Session = { admin: string; user: string }
export const test = base.extend<Record<never, never>, { session: Session }>({
  session: [async ({ playwright }, use) => {
    const request = await playwright.request.newContext()
    try { await use({ admin: await loginToken(request, 'ADMIN'), user: await loginToken(request, 'USER') }) }
    finally { await request.dispose() }
  }, { scope: 'worker' }],
})

export async function newUser(request: APIRequestContext, admin: string) {
  const email = `integration-${unique()}@example.test`
  const { id } = await call<{ id: number }>(request, 'POST', '/admin/users', admin, {
    email, password: initialPassword, role: 'user', firstName: 'Integration', lastName: 'Test',
    institution: 'Testschule', jobTitle: 'Lehrperson',
  }, 201)
  return { id, email, password: initialPassword }
}

// Daten bleiben in der Wegwerf-Datenbank bis zum abschliessenden compose down --volumes.
// So bleibt die Fehlerdiagnose möglich und es werden keine produktiven Daten bereinigt.
export async function newModule(request: APIRequestContext, token: string) {
  const result = await call<{ data: { id: number; code: string } }>(request, 'POST', '/modules', token, {
    code: `IT_${unique()}`, title: `Integration ${unique()}`, description: '',
  }, 201)
  return result.data
}

export async function newCourse(request: APIRequestContext, token: string, moduleId: number) {
  return call<{ id: number }>(request, 'POST', '/courses', token, {
    title: `Klasse ${unique()}`, fk_module_id: moduleId,
  }, 201)
}

export async function newDay(request: APIRequestContext, token: string, courseId: number) {
  return call<{ id: number; date: null }>(request, 'POST', `/courses/${courseId}/days`, token, {
    date: null, startTime: '08:00:00', endTime: '17:00:00',
  }, 201)
}
