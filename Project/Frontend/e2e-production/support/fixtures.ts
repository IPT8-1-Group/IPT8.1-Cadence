import { test as base, expect, type APIRequestContext } from '@playwright/test'
import { loginSession, revoke, type Session } from './api'
import { origin } from './settings'
import { Resources } from './resources'

type Accounts = { request: APIRequestContext; user: Session; admin: Session }

export const test = base.extend<{ resources: Resources }, { accounts: Accounts }>({
  accounts: [async ({ playwright }, use) => {
    const request = await playwright.request.newContext({ baseURL: origin, ignoreHTTPSErrors: false })
    const sessions: Session[] = []
    try {
      const user = await loginSession(request, 'USER'); sessions.push(user)
      const admin = await loginSession(request, 'ADMIN'); sessions.push(admin)
      if (user.user.id === admin.user.id) throw new Error('Admin- und Benutzer-Testkonto muessen verschieden sein.')
      await use({ request, user, admin })
    } finally {
      const errors: unknown[] = []
      for (const session of sessions) {
        try { await revoke(request, session) } catch (error) { errors.push(error) }
      }
      await request.dispose()
      if (errors.length) throw new AggregateError(errors, 'Testsitzungen konnten nicht vollstaendig beendet werden.')
    }
  }, { scope: 'worker' }],
  resources: async ({ accounts, context }, use, testInfo) => {
    const resources = new Resources(accounts.request, accounts.user, testInfo.outputPath('resources.json'))
    try { await use(resources) }
    finally {
      for (const page of context.pages()) await page.close()
      await resources.cleanup()
    }
  },
})

export { expect }
