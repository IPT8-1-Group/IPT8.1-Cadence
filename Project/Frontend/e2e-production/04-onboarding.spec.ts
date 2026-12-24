import fs from 'node:fs'
import { randomBytes } from 'node:crypto'
import { test, expect } from './support/fixtures'
import { call, enter, assertStatus, responseFor, revoke, type Profile, type Session } from './support/api'
import { onboarding, writes, required, testAddress } from './support/settings'
import { TestInbox } from './support/inbox'

type AccessRequest = { id: number; email: string; firstName?: string; first_name?: string; status: string }

test.skip(!writes || !onboarding,
  'Erzeugt eine dauerhafte Testanfrage und ein danach deaktiviertes Konto. CADENCE_PROD_ALLOW_WRITES=true und CADENCE_PROD_ALLOW_ONBOARDING=true erforderlich.')

test('[PROD-11] Zugangsanfrage, Adminfreigabe, echte E-Mail und Passwort-Link bis zum Login', async ({ page, browser, accounts }, testInfo) => {
  test.setTimeout(180_000)
  const nonce = randomBytes(6).toString('hex')
  const marker = `CD-TEST-${nonce}`
  const email = testAddress(required('CADENCE_PROD_REQUEST_EMAIL'), nonce)
  const password = `Cd${randomBytes(18).toString('hex')}!7`
  const manifest = testInfo.outputPath('onboarding.json')
  const inbox = new TestInbox()
  let requestId: number | undefined
  let browserSession: Session | undefined
  const initialUsers = await call<Profile[]>(accounts.request, 'GET', '/admin/users', accounts.admin)
  if (initialUsers.some((user) => user.email.toLowerCase() === email)) throw new Error('Generierte Testadresse existiert bereits; kein vorhandenes Konto wird veraendert.')

  const save = (status: string, userId?: number) => {
    fs.mkdirSync(testInfo.outputDir, { recursive: true })
    fs.writeFileSync(manifest, JSON.stringify({ marker, requestId, userId, status }, null, 2))
  }

  try {
    // Establish the inbox cursor before submitting/approving. Old messages cannot pass.
    await inbox.begin()
    await test.step('Neue Zugangsanfrage im Browser stellen', async () => {
      await page.goto('/register')
      await page.getByPlaceholder('Vorname', { exact: true }).fill(marker)
      await page.getByPlaceholder('Nachname', { exact: true }).fill('Produktionstest')
      await page.getByPlaceholder('E-Mail-Adresse', { exact: true }).fill(email)
      await page.getByPlaceholder('Schule / Institution', { exact: true }).fill(marker)
      await page.locator('#jobTitle').selectOption('user')
      const submitted = responseFor(page, 'POST', '/access-requests')
      await page.getByRole('button', { name: 'Anfrage senden', exact: true }).click()
      const response = await submitted
      await assertStatus(response, 201)
      const result = await response.json() as { id: number }
      if (!Number.isSafeInteger(result.id) || result.id < 1) throw new Error('Anfrage-ID fehlt.')
      requestId = result.id
      save('request-created')
    })

    await test.step('Nur die eigene Anfrage im Admin-Browser freigeben', async () => {
      const requests = await call<AccessRequest[]>(accounts.request, 'GET', '/admin/access-requests', accounts.admin)
      const current = requests.find((item) => item.id === requestId)
      if (!current || current.email.toLowerCase() !== email || (current.firstName ?? current.first_name) !== marker || current.status !== 'pending') {
        throw new Error('Anfrage passt nicht zur aktuellen Testidentitaet; keine Freigabe ausgefuehrt.')
      }
      const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL })
      try {
        const adminPage = await context.newPage()
        await enter(adminPage, accounts.admin, '/registrationrequest')
        await adminPage.getByPlaceholder('Anfragen suchen ...').fill(marker)
        await adminPage.getByRole('button').filter({ hasText: `${marker} Produktionstest` }).click()
        const approved = responseFor(adminPage, 'POST', `/admin/access-requests/${requestId}/approve`)
        await adminPage.getByRole('button', { name: 'Genehmigen', exact: true }).click()
        const response = await approved
        await assertStatus(response, 200)
        // The returned setPasswordLink/token are deliberately NOT used as evidence of delivery.
        const payload = await response.json() as { emailSent?: boolean }
        expect(payload.emailSent === true, 'Backend muss den SMTP-Versand bestaetigen.').toBe(true)
        save('request-approved')
      } finally { await context.close() }
    })

    await test.step('Tatsaechlich empfangene Mail lesen und Passwort im Browser setzen', async () => {
      const link = await inbox.waitForLink(email)
      await page.goto(link)
      await page.locator('#newPassword').fill(password)
      await page.locator('#confirmPassword').fill(password)
      const setPassword = responseFor(page, 'POST', '/auth/set-password')
      await page.getByRole('button', { name: 'Passwort festlegen', exact: true }).click()
      await assertStatus(await setPassword, 200)
      save('password-set')
    })

    await test.step('Mit dem neu erstellten Konto anmelden', async () => {
      await page.goto('/login')
      await page.locator('#email').fill(email)
      await page.locator('#password').fill(password)
      const pending = responseFor(page, 'POST', '/auth/login')
      await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
      const response = await pending
      await assertStatus(response, 200)
      browserSession = await response.json() as Session
      if (browserSession.user.email.toLowerCase() !== email || browserSession.user.role !== 'user') throw new Error('Neu angemeldetes Konto hat eine unerwartete Identitaet/Rolle.')
      await expect(page).toHaveURL(/\/dashboard$/)
      const profile = await call<{ user: Profile }>(accounts.request, 'GET', '/auth/me', browserSession)
      expect(profile.user.email.toLowerCase() === email).toBe(true)
      save('login-success', profile.user.id)
    })
  } finally {
    // Account deletion is not implemented by this backend. Deactivate only the
    // uniquely generated account, and keep the request as an explicitly documented audit row.
    const errors: unknown[] = []
    try { if (browserSession) await revoke(accounts.request, browserSession) } catch (error) { errors.push(error) }
    try {
      if (requestId !== undefined) {
        const requests = await call<AccessRequest[]>(accounts.request, 'GET', '/admin/access-requests', accounts.admin)
        const current = requests.find((item) => item.id === requestId)
        if (!current || current.email.toLowerCase() !== email || (current.firstName ?? current.first_name) !== marker) {
          throw new Error('Onboarding-Cleanup gestoppt: Anfrageidentitaet unklar.')
        }
        const users = await call<Profile[]>(accounts.request, 'GET', '/admin/users', accounts.admin)
        const created = users.filter((user) => user.email.toLowerCase() === email)
        if (created.length > 1) throw new Error('Onboarding-Cleanup gestoppt: Mehrdeutiges Testkonto.')
        const user = created[0]
        if (user) {
          if ((user.firstName ?? user.first_name) !== marker || user.role !== 'user' || initialUsers.some((old) => old.id === user.id)) {
            throw new Error('Onboarding-Cleanup gestoppt: Konto gehoert nicht zum Lauf.')
          }
          await call(accounts.request, 'PATCH', `/admin/users/${user.id}`, accounts.admin, { active: false })
          const inactive = await call<Profile>(accounts.request, 'GET', `/admin/users/${user.id}`, accounts.admin)
          if (Boolean(inactive.active)) throw new Error('Testkonto wurde nicht deaktiviert.')
          save('account-deactivated; request-retained', user.id)
        } else save('no-account; request-retained')
        if (current.status === 'pending') {
          await call(accounts.request, 'POST', `/admin/access-requests/${requestId}/reject`, accounts.admin)
        }
      }
    } catch (error) { errors.push(error) }
    try { await inbox.close() } catch (error) { errors.push(error) }
    await page.close()
    if (errors.length) throw new AggregateError(errors, 'Onboarding-Cleanup nicht vollstaendig; Manifest pruefen.')
  }
})
