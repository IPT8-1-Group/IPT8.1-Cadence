import type { APIRequestContext, Page, Response } from '@playwright/test'
import { expect } from '@playwright/test'
import { origin, required } from './settings'

export type Profile = { id: number; email: string; role: string; active: boolean; firstName?: string; first_name?: string }
export type Session = { token: string; private_key: string; user: Profile }
export type Module = { id: number; code: string; title: string; description: string | null }
export type Course = { id: number; title: string; fk_module_id: number }
export type Day = { id: number; date: number | null; courseId: number; startTime: string; endTime: string }
export type Outline = { id: number; title: string; fk_module: number; day_index: number | null; position: number }
export type Entry = { id: number; topic: string; fk_course_day: number; dur_min: number; method: string | null; medium: string | null; comment: string | null; desc: string | null }

export async function raw(request: APIRequestContext, method: string, endpoint: string,
  session?: Session, data?: unknown) {
  if (!endpoint.startsWith('/') || endpoint.startsWith('//')) throw new Error('Ungueltiger API-Pfad.')
  const url = new URL(`/api${endpoint}`, origin)
  if (url.origin !== origin) throw new Error('Fremder API-Origin abgewiesen.')
  return request.fetch(url.href, {
    method, data, maxRedirects: 0, timeout: 25_000,
    headers: { ...(session ? { Authorization: `Bearer ${session.token}` } : {}), 'Cache-Control': 'no-cache' },
  })
}

export async function call<T = unknown>(request: APIRequestContext, method: string, endpoint: string,
  session?: Session, data?: unknown, status = 200): Promise<T> {
  const response = await raw(request, method, endpoint, session, data)
  if (response.status() !== status) {
    // Do not include response bodies: they may contain JWTs, keys or personal data.
    throw new Error(`${method} /api${endpoint.split('?')[0]}: HTTP ${response.status()}, erwartet ${status}.`)
  }
  if (status === 204) return undefined as T
  if (!(response.headers()['content-type'] || '').includes('application/json')) {
    throw new Error(`${method} /api${endpoint.split('?')[0]} liefert kein JSON.`)
  }
  return response.json() as Promise<T>
}

export async function loginSession(request: APIRequestContext, role: 'USER' | 'ADMIN') {
  const email = required(`CADENCE_PROD_${role}_EMAIL`)
  const session = await call<Session>(request, 'POST', '/auth/login', undefined, {
    email, password: required(`CADENCE_PROD_${role}_PASSWORD`),
  })
  validateSession(session, email, role === 'ADMIN' ? 'admin' : 'user')
  return session
}

export function validateSession(session: Session, email: string, role: string) {
  if (!session.token || !session.private_key || !session.user ||
      session.user.email.toLowerCase() !== email.toLowerCase() || session.user.role !== role) {
    throw new Error('Testkonto hat nicht die erwartete Identitaet/Rolle oder die Login-Antwort ist unvollstaendig.')
  }
}

export async function revoke(request: APIRequestContext, session: Session) {
  const response = await raw(request, 'POST', '/auth/logout', undefined, {
    email: session.user.email, private_key: session.private_key,
  })
  if (![200, 401].includes(response.status())) throw new Error(`Testsitzung konnte nicht beendet werden: HTTP ${response.status()}.`)
}

export function responseFor(page: Page, method: string, endpoint: string) {
  return page.waitForResponse((response) => {
    const url = new URL(response.url())
    return url.origin === origin && url.pathname === `/api${endpoint}` && response.request().method() === method
  })
}

export async function assertStatus(response: Response, status: number) {
  if (response.status() !== status) throw new Error(`Browser-API ${new URL(response.url()).pathname}: HTTP ${response.status()}, erwartet ${status}.`)
}

export async function browserLogin(page: Page, role: 'USER' | 'ADMIN'): Promise<Session> {
  await page.goto('/login')
  await page.locator('#email').fill(required(`CADENCE_PROD_${role}_EMAIL`))
  await page.locator('#password').fill(required(`CADENCE_PROD_${role}_PASSWORD`))
  const pending = responseFor(page, 'POST', '/auth/login')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  const response = await pending
  await assertStatus(response, 200)
  const session = await response.json() as Session
  validateSession(session, required(`CADENCE_PROD_${role}_EMAIL`), role === 'ADMIN' ? 'admin' : 'user')
  await expect(page).toHaveURL(role === 'ADMIN' ? /\/registrationrequest$/ : /\/dashboard$/)
  return session
}

export async function enter(page: Page, session: Session, route: string) {
  // Session bootstrap for non-login tests; no route mocks and no forged JWTs.
  await page.goto('/login')
  await page.evaluate((token) => sessionStorage.setItem('cadence.jwt', token), session.token)
  await page.goto(route)
}
