import { randomUUID } from 'node:crypto'
import {
  expect,
  test as base,
  type APIRequestContext,
  type APIResponse,
  type Page,
  type Request,
  type Response,
} from '@playwright/test'

const email = process.env.CADENCE_E2E_USER_EMAIL
const password = process.env.CADENCE_E2E_USER_PASSWORD
const configuredApi = process.env.CADENCE_E2E_API_URL
const api =
  (configuredApi ?? '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api(?:\/auth)?$/, '') + '/api'

const isLoginPost = (request: Request) =>
  request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/auth/login')

function requestAddress(url: string) {
  const { origin, pathname } = new URL(url)
  return origin + pathname
}

async function login(page: Page) {
  await page.goto('/login')
  await page.locator('#email').fill(email!)
  await page.locator('#password').fill(password!)
  const submit = page.getByRole('button', { name: 'Anmelden', exact: true })
  await expect(
    page
      .locator('form')
      .filter({ has: page.locator('#email') })
      .locator(':invalid'),
    'Loginformular ungültig. Prüfe die Test-E-Mail und das Passwort in .env.e2e.',
  ).toHaveCount(0, { timeout: 1_000 })

  const [loginRequest] = await Promise.all([
    page.waitForRequest(isLoginPost, { timeout: 8_000 }).catch((cause: unknown) => {
      throw new Error('Der Browser hat nach dem Klick keinen Login-POST gesendet.', { cause })
    }),
    submit.click({ timeout: 8_000 }),
  ])
  const expectedAddress = requestAddress(`${api}/auth/login`)
  const actualAddress = requestAddress(loginRequest.url())
  expect(
    actualAddress,
    'Frontend-API weicht ab. VITE_API_URL und CADENCE_E2E_API_URL müssen auf dasselbe Backend zeigen. Starte einen bereits laufenden Vite-Server mit den richtigen Variablen neu.',
  ).toBe(expectedAddress)

  const response = await loginRequest.response()
  if (!response) {
    throw new Error(
      `Login-POST an ${actualAddress} hat keine HTTP-Antwort erhalten (${loginRequest.failure()?.errorText ?? 'unbekannter Netzwerkfehler'}). Prüfe, ob das Backend läuft und ob CORS den Frontend-Origin erlaubt.`,
    )
  }

  if (response.status() === 429) {
    throw new Error(
      'Login durch das Rate-Limit blockiert (HTTP 429). Warte bis zum Ablauf des Limits, bevor du den Test erneut startest.',
    )
  }

  expect(
    response.ok(),
    `Login an ${actualAddress} lieferte HTTP ${response.status()}. Prüfe bei 401/403 die Zugangsdaten und ob das Testkonto aktiv ist.`,
  ).toBe(true)
  await expect(page).toHaveURL(/\/dashboard$/)
  const token = await page.evaluate(() => sessionStorage.getItem('cadence.jwt'))
  expect(token).toBeTruthy()
  return token!
}

const test = base.extend<{ session: Record<string, string> }, { sessionToken: string }>({
  sessionToken: [
    async ({ browser }, use, workerInfo) => {
      const context = await browser.newContext({
        baseURL: workerInfo.project.use.baseURL,
        timezoneId: 'Europe/Zurich',
      })
      try {
        await use(await login(await context.newPage()))
      } finally {
        await context.close()
      }
    },
    { scope: 'worker' },
  ],
  session: async ({ page, sessionToken }, use) => {
    await page.goto('/login')
    await page.evaluate((token) => sessionStorage.setItem('cadence.jwt', token), sessionToken)
    await use({ Authorization: `Bearer ${sessionToken}` })
  },
})

async function assertApiOk(response: APIResponse | Response, operation: string) {
  if (response.ok()) return

  // Only include structured error identifiers. Response bodies may contain sensitive data.
  const body = (await response.json().catch(() => null)) as {
    error?: { code?: string; details?: { fields?: Record<string, unknown> } }
  } | null
  const code = body?.error?.code
  const fields = Object.keys(body?.error?.details?.fields ?? {}).filter((key) =>
    /^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(key),
  )
  const codeInfo = code && /^[A-Z0-9_]{1,60}$/.test(code) ? ` (${code})` : ''
  const fieldInfo = fields.length ? `. Felder: ${fields.join(', ')}` : ''
  throw new Error(`${operation}: HTTP ${response.status()}${codeInfo}${fieldInfo}`)
}

test.describe('Cadence mit isoliertem Testbackend', () => {
  test.skip(
    !email || !password || !configuredApi,
    'CADENCE_E2E_API_URL und Zugangsdaten eines Testbenutzers fehlen.',
  )
  test.use({ timezoneId: 'Europe/Zurich' })

  async function deleteResource(
    request: APIRequestContext,
    path: string,
    headers: Record<string, string>,
  ) {
    const response = await request.delete(`${api}${path}`, { headers })
    expect([200, 204, 404], `Testdatensatz ${path} entfernen`).toContain(response.status())
  }

  test('[AUTH-05] Backend verweigert einem normalen Benutzer Admin-Daten', async ({
    page,
    request,
    session: headers,
  }) => {
    await page.goto('/users')
    await expect(page).toHaveURL(/\/dashboard$/)
    const response = await request.get(`${api}/admin/users`, { headers })
    expect(
      response.status(),
      'GET /api/admin/users muss für die Rolle user HTTP 403 liefern.',
    ).toBe(403)
  })

  test('[TECH-04/05] speichert eine Ablaufzeile aus dem Browser und liest sie nach Reload aus dem Backend', async ({
    page,
    request,
    session: headers,
  }) => {
    const pageErrors: string[] = []
    const failedApi: string[] = []
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('requestfailed', (req) => {
      if (req.url().startsWith(api)) failedApi.push(new URL(req.url()).pathname)
    })
    const prefix = `FE-${randomUUID().slice(0, 8)}`
    let moduleId: number | undefined
    let courseId: number | undefined
    let dayId: number | undefined
    let entryId: number | undefined
    try {
      const create = await request.post(`${api}/modules`, {
        headers,
        data: { code: prefix, title: prefix, description: '' },
      })
      await assertApiOk(create, 'POST /api/modules')
      const savedModule = (await create.json()).data as { id: number }
      moduleId = savedModule.id
      expect(moduleId).toBeGreaterThan(0)

      const course = await request.post(`${api}/courses`, {
        headers,
        data: { title: prefix, fk_module_id: moduleId, dayCount: 1 },
      })
      await assertApiOk(course, 'POST /api/courses')
      const savedCourse = (await course.json()) as { id: number }
      courseId = savedCourse.id
      expect(courseId).toBeGreaterThan(0)
      const day = await request.post(`${api}/courses/${courseId}/days`, {
        headers,
        data: { date: '2026-12-07', startTime: '08:15', endTime: '11:45' },
      })
      await assertApiOk(day, 'POST /api/courses/:id/days')
      dayId = ((await day.json()) as { id: number }).id
      expect(dayId).toBeGreaterThan(0)

      await page.goto(`/detailedplanning/${moduleId}`)
      await page.getByRole('button', { name: 'Zeile hinzufügen' }).click()
      const dialog = page.getByRole('dialog', { name: 'Zeile hinzufügen' })
      await dialog.getByLabel('Inhalt', { exact: true }).fill(prefix)
      const write = page.waitForResponse(
        (response) =>
          response.url() === `${api}/feinplanung` && response.request().method() === 'POST',
      )
      await dialog.getByRole('button', { name: 'Speichern' }).click()
      const saved = await write
      await assertApiOk(saved, 'POST /api/feinplanung')
      entryId = ((await saved.json()) as { id: number }).id
      expect(entryId).toBeGreaterThan(0)
      const entry = page.getByRole('combobox', { name: `Aktionen für ${prefix}` })
      await expect(entry).toBeVisible()
      const dayPlanUrl = `${api}/feinplanung?dayId=${dayId}`
      const [browserRead] = await Promise.all([
        page.waitForResponse(
          (response) => response.url() === dayPlanUrl && response.request().method() === 'GET',
        ),
        page.reload(),
      ])
      // A browser may revalidate the cached plan and receive 304 without a body.
      if (browserRead.status() !== 304) {
        await assertApiOk(browserRead, 'GET /api/feinplanung im Browser nach Reload')
      }
      await expect(entry).toBeVisible()

      // Verify persistence with a separate request that has no browser cache or validators.
      const backendRead = await request.get(dayPlanUrl, {
        headers: { ...headers, 'Cache-Control': 'no-cache' },
      })
      await assertApiOk(backendRead, 'GET /api/feinplanung direkt vom Backend')
      const persisted = (await backendRead.json()).entries as unknown[]
      expect(persisted).toContainEqual(
        expect.objectContaining({ id: entryId, fk_course_day: dayId, topic: prefix }),
      )
      expect(pageErrors).toEqual([])
      expect(failedApi).toEqual([])
    } finally {
      // Run each cleanup even when an earlier resource could not be removed.
      const cleanupErrors: unknown[] = []
      for (const path of [
        entryId && `/feinplanung/${entryId}`,
        courseId && dayId && `/courses/${courseId}/days/${dayId}`,
        courseId && `/courses/${courseId}`,
        moduleId && `/modules/${moduleId}`,
      ]) {
        if (!path) continue
        try {
          await deleteResource(request, path, headers)
        } catch (error) {
          cleanupErrors.push(error)
        }
      }
      if (cleanupErrors.length)
        throw new AggregateError(
          cleanupErrors,
          'Testdaten konnten nicht vollständig entfernt werden.',
        )
    }
  })
})
