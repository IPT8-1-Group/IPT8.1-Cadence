import { test, expect, type APIRequestContext } from '@playwright/test'
import { originFrom, passwordLink, testAddress, origin, assertOnboardingSettings } from '../support/settings'
import { redact } from '../support/safe-reporter'
import { raw, type Session } from '../support/api'
import { ownsText, Resources } from '../support/resources'

const session: Session = { token: 'test-token', private_key: 'test-key', user: { id: 1, email: 'test@example.test', role: 'user', active: true } }

test('production origin rejects cleartext, embedded credentials, paths and queries', () => {
  expect(originFrom('https://cadence.example.test')).toBe('https://cadence.example.test')
  for (const value of ['http://example.test', 'https://u:p@example.test', 'https://example.test/path', 'https://example.test/?token=x']) {
    expect(() => originFrom(value)).toThrow()
  }
})

test('onboarding uses a new, bounded recipient alias instead of a fixed real account', () => {
  expect(testAddress('cd+{id}@example.test', 'abc123')).toBe('cd+abc123@example.test')
  expect(() => testAddress('existing@example.test', 'abc')).toThrow()
  expect(() => testAddress('{id}{id}@example.test', 'abc')).toThrow()
  expect(() => testAddress(`prefix${'x'.repeat(45)}{id}@example.test`, 'abc')).toThrow()
})

test('mail link must have a reset token and the configured deployment origin', () => {
  expect(passwordLink(`Open ${origin}/set-password?token=fake-test-token`)).toBe(`${origin}/set-password?token=fake-test-token`)
  expect(passwordLink(`${origin}/set-password`)).toBeUndefined()
  expect(() => passwordLink('https://foreign.example.test/set-password?token=fake')).toThrow(/Origin/)
})

test('safe reporter redacts reset query tokens, JWT shapes and configured passwords', () => {
  const previous = process.env.CADENCE_PROD_USER_PASSWORD
  process.env.CADENCE_PROD_USER_PASSWORD = 'test-password-only'
  try {
    const text = redact('https://example.test/set-password?token=private-reset&x=1 test-password-only eyJabc.payload.signature')
    expect(text).not.toContain('private-reset')
    expect(text).not.toContain('test-password-only')
    expect(text).not.toContain('eyJabc.payload.signature')
  } finally {
    if (previous === undefined) delete process.env.CADENCE_PROD_USER_PASSWORD
    else process.env.CADENCE_PROD_USER_PASSWORD = previous
  }
})

test('API calls use the configured origin and do not follow redirects with credentials', async () => {
  let actualUrl = ''
  let options: Record<string, unknown> = {}
  const request = { fetch: async (url: string, opts: Record<string, unknown>) => { actualUrl = url; options = opts; return {} } } as unknown as APIRequestContext
  await raw(request, 'GET', '/auth/me', session)
  expect(actualUrl).toBe(`${origin}/api/auth/me`)
  expect(options.maxRedirects).toBe(0)
  await expect(raw(request, 'GET', '//foreign.example.test', session)).rejects.toThrow()
})

function fakeScope() {
  const deleted: string[] = []
  const rows = new Map<string, unknown>()
  const request = { fetch: async (url: string, options: { method: string }) => {
    const endpoint = new URL(url).pathname.replace(/^\/api/, '') + new URL(url).search
    if (options.method === 'DELETE') { deleted.push(endpoint); rows.delete(endpoint); return { status: () => 204 } }
    const status = rows.has(endpoint) ? 200 : 404
    return { status: () => status, headers: () => ({ 'content-type': 'application/json' }), json: async () => rows.get(endpoint) }
  } } as unknown as APIRequestContext
  const scope = new Resources(request, session)
  scope.registerModule({ id: 10, code: scope.code, title: `${scope.marker} Modul`, description: null })
  rows.set('/modules/10', { data: { id: 10, code: scope.code, title: `${scope.marker} Modul` } })
  rows.set('/courses', [])
  rows.set('/grobplanung?moduleId=10', [])
  return { scope, rows, deleted }
}

test('cleanup refuses unknown descendants instead of cascading into them', async () => {
  const { scope, rows, deleted } = fakeScope()
  rows.set('/courses', [{ id: 999, fk_module_id: 10, title: 'Not created by this test' }])
  await expect(scope.cleanup()).rejects.toThrow(/nicht registrierte Klasse/)
  expect(deleted).toEqual([])
})

test('cleanup refuses changed identity and cannot register arbitrary objects', async () => {
  const { scope, rows, deleted } = fakeScope()
  expect(ownsText('real module', scope.marker)).toBe(false)
  expect(() => scope.registerCourse({ id: 3, title: 'Real course', fk_module_id: 10 })).toThrow()
  rows.set('/modules/10', { data: { id: 10, code: 'REAL', title: 'Real module' } })
  await expect(scope.cleanup()).rejects.toThrow(/Identitaet/)
  expect(deleted).toEqual([])
})

test('cleanup deletes only registered IDs, children before parents', async () => {
  const { scope, rows, deleted } = fakeScope()
  const course = { id: 20, title: `${scope.marker} Klasse`, fk_module_id: 10 }
  const day = { id: 30, courseId: 20, date: null, startTime: '08:00:00', endTime: '12:00:00' }
  const outline = { id: 40, title: `${scope.marker} Thema`, fk_module: 10, day_index: 0, position: 0 }
  const entry = { id: 50, topic: `${scope.marker} Lektion`, fk_course_day: 30, dur_min: 30, method: null, medium: null, comment: null, desc: null }
  scope.registerCourse(course); scope.registerDay(day); scope.registerOutline(outline); scope.registerEntry(entry)
  rows.set('/courses', [course]); rows.set('/courses/20', course); rows.set('/courses/20/days', [day])
  rows.set('/courses/days/30', day); rows.set('/grobplanung?moduleId=10', [outline])
  rows.set('/grobplanung/40', outline); rows.set('/feinplanung?dayId=30', { entries: [entry] }); rows.set('/feinplanung/50', entry)
  await scope.cleanup()
  expect(deleted).toEqual(['/feinplanung/50', '/grobplanung/40', '/courses/days/30', '/courses/20', '/modules/10'])
})

test('cleanup stops on a failed child delete and does not cascade through its parents', async () => {
  const { scope, rows, deleted } = fakeScope()
  const course = { id: 20, title: `${scope.marker} Klasse`, fk_module_id: 10 }
  scope.registerCourse(course)
  rows.set('/courses', [course]); rows.set('/courses/20', course); rows.set('/courses/20/days', [])
  const original = scope.request.fetch.bind(scope.request)
  scope.request.fetch = (async (url: string, options: { method: string }) => {
    if (options.method === 'DELETE' && url.endsWith('/courses/20')) return { status: () => 500 }
    return original(url, options)
  }) as APIRequestContext['fetch']
  await expect(scope.cleanup()).rejects.toThrow(/HTTP 500/)
  expect(deleted).toEqual([])
})

const onboardingEnv = {
  CADENCE_PROD_ALLOW_WRITES: 'true',
  CADENCE_PROD_ALLOW_ONBOARDING: 'true',
  CADENCE_PROD_REQUEST_EMAIL: 'cd+{id}@example.test',
  CADENCE_PROD_IMAP_HOST: 'imap.example.test',
  CADENCE_PROD_IMAP_USER: 'cd@example.test',
  CADENCE_PROD_IMAP_PASSWORD: 'test-only-password',
}

test('mandatory onboarding accepts complete configuration', () => {
  expect(() => assertOnboardingSettings(onboardingEnv)).not.toThrow()
})

test('mandatory onboarding fails for every missing mailbox setting instead of skipping', () => {
  for (const name of ['CADENCE_PROD_REQUEST_EMAIL', 'CADENCE_PROD_IMAP_HOST', 'CADENCE_PROD_IMAP_USER', 'CADENCE_PROD_IMAP_PASSWORD']) {
    expect(() => assertOnboardingSettings({ ...onboardingEnv, [name]: '' })).toThrow(name)
  }
})

test('mandatory onboarding requires explicit write flags and a unique recipient template', () => {
  for (const name of ['CADENCE_PROD_ALLOW_WRITES', 'CADENCE_PROD_ALLOW_ONBOARDING']) {
    expect(() => assertOnboardingSettings({ ...onboardingEnv, [name]: 'false' })).toThrow(name)
  }
  expect(() => assertOnboardingSettings({ ...onboardingEnv, CADENCE_PROD_REQUEST_EMAIL: 'existing@example.test' })).toThrow(/Platzhalter/)
  expect(() => assertOnboardingSettings({ ...onboardingEnv, CADENCE_PROD_IMAP_PORT: 'invalid' })).toThrow(/IMAP-Port/)
})
