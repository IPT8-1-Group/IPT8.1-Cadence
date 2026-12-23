import { expect } from '@playwright/test'
import { api, browserLogin, browserStatus, call, enter, initialPassword, newCourse, newDay,
  newModule, newUser, responseFor, test, unique } from './support/backend'

test.describe('Durchgängige Abläufe mit echtem Backend', () => {
  test.skip(!process.env.CADENCE_E2E_FULL_STACK,
    'Mit scripts/run-integration.mjs und isolierter Datenbank ausführen.')

  test('[INT-01] Zugangsanfrage → Freigabe → E-Mail-Link → Passwort → Login', async ({ page, browser, request, session }) => {
    const firstName = `Anfrage${unique()}`
    const email = `${firstName.toLowerCase()}@example.test`
    await page.goto('/register')
    await page.getByPlaceholder('Vorname', { exact: true }).fill(firstName)
    await page.getByPlaceholder('Nachname', { exact: true }).fill('Integration')
    await page.getByPlaceholder('E-Mail-Adresse', { exact: true }).fill(email)
    await page.getByPlaceholder('Schule / Institution', { exact: true }).fill('Testschule')
    await page.locator('#jobTitle').selectOption('user')
    const submitted = responseFor(page, 'POST', '/access-requests')
    await page.getByRole('button', { name: 'Anfrage senden', exact: true }).click()
    const submittedResponse = await submitted
    await browserStatus(submittedResponse, 201)
    const { id } = await submittedResponse.json() as { id: number }

    const adminContext = await browser.newContext({ baseURL: process.env.CADENCE_E2E_FRONTEND_URL })
    try {
      const adminPage = await adminContext.newPage()
      await enter(adminPage, session.admin, '/registrationrequest')
      await adminPage.getByPlaceholder('Anfragen suchen ...').fill(firstName)
      await adminPage.getByRole('button').filter({ hasText: `${firstName} Integration` }).click()
      const approved = responseFor(adminPage, 'POST', `/admin/access-requests/${id}/approve`)
      await adminPage.getByRole('button', { name: 'Genehmigen', exact: true }).click()
      const approvedResponse = await approved
      await browserStatus(approvedResponse, 200)
      expect((await approvedResponse.json() as { emailSent: boolean }).emailSent).toBe(true)
    } finally { await adminContext.close() }

    // Den Link ausschliesslich aus der per SMTP empfangenen Mail lesen.
    // Die Freigabe-Antwort ist keine Ersatzquelle für diesen Test.
    let mail = ''
    await expect.poll(async () => {
      const response = await request.get(`${process.env.CADENCE_E2E_MAILPIT_URL}/view/latest.txt`,
        { params: { query: `to:${email}` } })
      if (response.status() === 404) return false
      expect(response.status()).toBe(200)
      mail = await response.text()
      return mail.includes('/set-password?token=')
    }, { timeout: 20_000, message: 'Freigabe-Mail fehlt im Test-Mailserver.' }).toBe(true)
    const links = mail.match(/https?:\/\/[^\s<>"']+/g) ?? []
    const link = links.find(value => new URL(value).pathname === '/set-password')
    expect(Boolean(link), 'Passwort-Link in E-Mail fehlt.').toBe(true)
    const parsed = new URL(link!)
    expect(parsed.origin).toBe(new URL(process.env.CADENCE_E2E_FRONTEND_URL!).origin)
    expect(Boolean(parsed.searchParams.get('token'))).toBe(true)
    await page.goto(link!)
    await page.locator('#newPassword').fill(initialPassword)
    await page.locator('#confirmPassword').fill(initialPassword)
    const setPassword = responseFor(page, 'POST', '/auth/set-password')
    await page.getByRole('button', { name: 'Passwort festlegen', exact: true }).click()
    await browserStatus(await setPassword, 200)
    await call(request, 'POST', '/auth/set-password', undefined, {
      token: parsed.searchParams.get('token'), password: 'AnderesPasswort456!',
    }, 400)
    const token = await browserLogin(page, email, initialPassword)
    const profile = await call<{ user: { email: string; role: string } }>(request, 'GET', '/auth/me', token)
    expect(profile.user.email).toBe(email)
    expect(profile.user.role).toBe('user')
  })

  test('[INT-02] Modul und undatierter Kurstag behalten Feinplanung nach Reload', async ({ page, request, session }) => {
    const module = await newModule(request, session.user)
    const course = await newCourse(request, session.user, module.id)
    const day = await newDay(request, session.user, course.id)
    expect(day.date).toBeNull()
    const outline = await call<{ id: number }>(request, 'POST', '/grobplanung', session.user,
      { title: 'Integrationsthema', fk_module: module.id, fk_course: course.id, dayId: day.id }, 201)
    const topic = `Browserzeile ${unique()}`
    await enter(page, session.user, `/detailedplanning/${module.id}`)
    await page.getByRole('button', { name: 'Zeile hinzufügen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Zeile hinzufügen' })
    await dialog.getByLabel('Inhalt', { exact: true }).fill(topic)
    const saved = responseFor(page, 'POST', '/feinplanung')
    await dialog.getByRole('button', { name: 'Speichern', exact: true }).click()
    await browserStatus(await saved, 201)
    await expect(page.getByRole('combobox', { name: `Aktionen für ${topic}`, exact: true })).toBeVisible()
    await page.reload()
    await expect(page.getByRole('combobox', { name: `Aktionen für ${topic}`, exact: true })).toBeVisible()
    const plan = await call<{ day: { date: null }; entries: { id: number; topic: string; fk_course_day: number }[] }>(
      request, 'GET', `/feinplanung?dayId=${day.id}`, session.user)
    expect(plan.day.date).toBeNull()
    expect(plan.entries.filter(entry => entry.topic === topic)).toHaveLength(1)
    expect(plan.entries.find(entry => entry.topic === topic)?.fk_course_day).toBe(day.id)
    const outlines = await call<{ id: number }[]>(request, 'GET', `/grobplanung?moduleId=${module.id}`, session.user)
    expect(outlines.some(item => item.id === outline.id)).toBe(true)
  })

  test('[INT-03] Themenverschiebung nimmt verknüpfte Zeilen mit und lässt andere Klasse unverändert', async ({ request, session }) => {
    // API-Integrationstest: echte Controller, Transaktion und Datenbank; kein simuliertes Drag-and-drop.
    const module = await newModule(request, session.user)
    const a = await newCourse(request, session.user, module.id)
    const b = await newCourse(request, session.user, module.id)
    const a1 = await newDay(request, session.user, a.id)
    const a2 = await newDay(request, session.user, a.id)
    const b1 = await newDay(request, session.user, b.id)
    const outline = await call<{ id: number }>(request, 'POST', '/grobplanung', session.user,
      { title: 'Gemeinsames Thema', fk_module: module.id, fk_course: a.id, dayId: a1.id }, 201)
    for (const [dayId, topic] of [[a1.id, 'A Teil 1'], [a1.id, 'A Teil 2'], [b1.id, 'B bleibt']] as const) {
      await call(request, 'POST', '/feinplanung', session.user,
        { topic, dur_min: 15, fk_course_day: dayId, fk_outline_planning: outline.id }, 201)
    }
    type Plan = { entries: { id: number; topic: string; fk_course_day: number; fk_outline_planning: number }[] }
    const beforeA = await call<Plan>(request, 'GET', `/feinplanung?dayId=${a1.id}`, session.user)
    const beforeB = await call<Plan>(request, 'GET', `/feinplanung?dayId=${b1.id}`, session.user)
    const beforeBPlacements = await call<unknown>(request, 'GET', `/grobplanung/course/${b.id}/placements`, session.user)
    await call(request, 'PUT', `/grobplanung/course/${a.id}/placements`, session.user,
      { outlineId: outline.id, fromDayId: a1.id, targetDayId: a2.id, orderedIds: [outline.id] })
    const oldPlan = await call<Plan>(request, 'GET', `/feinplanung?dayId=${a1.id}`, session.user)
    const movedPlan = await call<Plan>(request, 'GET', `/feinplanung?dayId=${a2.id}`, session.user)
    expect(oldPlan.entries).toHaveLength(0)
    expect(movedPlan.entries.map(entry => entry.id)).toEqual(beforeA.entries.map(entry => entry.id))
    expect(movedPlan.entries.map(entry => entry.topic)).toEqual(['A Teil 1', 'A Teil 2'])
    expect(movedPlan.entries.every(entry => entry.fk_course_day === a2.id && entry.fk_outline_planning === outline.id)).toBe(true)
    expect((await call<Plan>(request, 'GET', `/feinplanung?dayId=${b1.id}`, session.user)).entries).toEqual(beforeB.entries)
    expect(await call(request, 'GET', `/grobplanung/course/${b.id}/placements`, session.user)).toEqual(beforeBPlacements)
  })

  test('[INT-04] Passwortänderung beendet alte Sitzung und erlaubt Login mit neuem Passwort', async ({ page, request, session }) => {
    const account = await newUser(request, session.admin)
    const oldToken = await browserLogin(page, account.email, account.password)
    await page.goto('/settings')
    await page.locator('#current-password').fill(account.password)
    await page.locator('#new-password').fill('NeuesIntegration456!')
    await page.locator('#confirm-password').fill('NeuesIntegration456!')
    const changed = responseFor(page, 'POST', '/auth/change-password')
    await page.getByRole('button', { name: 'Passwort ändern', exact: true }).click()
    await browserStatus(await changed, 200)
    await expect(page).toHaveURL(/\/login\?reason=password-changed$/)
    expect(await page.evaluate(() => sessionStorage.getItem('cadence.jwt'))).toBeNull()
    await call(request, 'GET', '/auth/me', oldToken, undefined, 401)
    await call(request, 'POST', '/auth/login', undefined, { email: account.email, password: account.password }, 401)
    await browserLogin(page, account.email, 'NeuesIntegration456!')
  })

  test('[INT-05] Admin legt Benutzer an, behält Sitzung; Lehrperson darf das nicht', async ({ page, request, session }) => {
    const email = `admin-created-${unique()}@example.test`
    await enter(page, session.admin, '/users')
    await page.getByRole('button', { name: 'Benutzer erstellen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Benutzer erstellen' })
    // Aktuelle Labels besitzen kein for/id; Textfelder daher innerhalb des Dialogs eingrenzen.
    const textFields = dialog.locator('input[type="text"]')
    await textFields.nth(0).fill('Integration')
    await textFields.nth(1).fill('Benutzer')
    await dialog.locator('input[type="email"]').fill(email)
    await dialog.locator('input[type="password"]').fill(initialPassword)
    await dialog.locator('select').selectOption('user')
    const created = responseFor(page, 'POST', '/admin/users')
    await dialog.getByRole('button', { name: 'Erstellen', exact: true }).click()
    const response = await created
    await browserStatus(response, 201)
    const { id } = await response.json() as { id: number }
    await expect(dialog).toBeHidden()
    expect(await page.evaluate(() => sessionStorage.getItem('cadence.jwt') !== null)).toBe(true)
    const me = await call<{ user: { role: string } }>(request, 'GET', '/auth/me', session.admin)
    expect(me.user.role).toBe('admin')
    const user = await call<{ email: string; role: string }>(request, 'GET', `/admin/users/${id}`, session.admin)
    expect(user.email).toBe(email)
    expect(user.role).toBe('user')
    const forbiddenEmail = `forbidden-${unique()}@example.test`
    await call(request, 'POST', '/admin/users', session.user,
      { email: forbiddenEmail, password: initialPassword, role: 'admin' }, 403)
    const users = await call<{ email: string }[]>(request, 'GET', '/admin/users', session.admin)
    expect(users.some(item => item.email === forbiddenEmail)).toBe(false)
    expect(await page.evaluate(() => sessionStorage.getItem('cadence.jwt'))).toBe(session.admin)
  })

  test('[INT-06] Backend-Konflikt zeigt Fehler und erzeugt keinen doppelten Benutzer', async ({ page, request, session }) => {
    const account = await newUser(request, session.admin)
    await enter(page, session.admin, '/users')
    await page.getByRole('button', { name: 'Benutzer erstellen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Benutzer erstellen' })
    await dialog.locator('input[type="text"]').nth(0).fill('Doppelter')
    await dialog.locator('input[type="text"]').nth(1).fill('Benutzer')
    await dialog.locator('input[type="email"]').fill(account.email)
    await dialog.locator('input[type="password"]').fill(initialPassword)
    const failed = responseFor(page, 'POST', '/admin/users')
    await dialog.getByRole('button', { name: 'Erstellen', exact: true }).click()
    const response = await failed
    await browserStatus(response, 409)
    const payload = await response.json() as { error: { message: string } }
    expect(Boolean(payload.error.message)).toBe(true)
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(payload.error.message, { exact: true })).toBeVisible()
    const users = await call<{ id: number; email: string }[]>(request, 'GET', '/admin/users', session.admin)
    expect(users.filter(item => item.email === account.email).map(item => item.id)).toEqual([account.id])
    await page.reload()
    const persisted = await call<{ id: number; email: string }[]>(request, 'GET', '/admin/users', session.admin)
    expect(persisted.filter(item => item.email === account.email)).toHaveLength(1)
    expect(new URL(response.url()).origin).toBe(new URL(api).origin)
  })
})
