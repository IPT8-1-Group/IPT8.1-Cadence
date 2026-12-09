import { beforeEach, describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({ isAuth: false, isAdmin: false }))
vi.mock('@/stores/authStore.ts', () => ({ useAuthStore: () => auth }))
import router from '../router/index.ts'

beforeEach(async () => {
  auth.isAuth = false
  auth.isAdmin = false
  await router.replace('/login')
})

const userPages = [
  '/dashboard',
  '/modules',
  '/moduledetail/1',
  '/detailedplanning/1',
  '/outlinePlanning/1',
]
const adminPages = ['/admin', '/registrationrequest', '/users']

describe('Rollentrennung im Router', () => {
  it.each([...userPages, ...adminPages, '/settings'])(
    'leitet Gäste von %s zum Login',
    async (path) => {
      await router.push(path)
      expect(router.currentRoute.value.name).toBe('Login')
    },
  )

  it.each(userPages)('leitet Admins von %s ins Adminpanel', async (path) => {
    auth.isAuth = auth.isAdmin = true
    await router.push(path)
    expect(router.currentRoute.value.name).toBe('RegistrationRequest')
  })

  it.each(adminPages)('leitet normale Benutzer von %s zum Dashboard', async (path) => {
    auth.isAuth = true
    await router.push(path)
    expect(router.currentRoute.value.name).toBe('Dashboard')
  })

  it.each(userPages)('laesst normale Benutzer auf %s', async (path) => {
    auth.isAuth = true
    await router.push(path)
    expect(router.currentRoute.value.path).toBe(path)
  })

  it.each(['/registrationrequest', '/users'])('laesst Admins auf %s', async (path) => {
    auth.isAuth = auth.isAdmin = true
    await router.push(path)
    expect(router.currentRoute.value.path).toBe(path)
  })

  it.each([false, true])(
    'laesst Einstellungen fuer beide Rollen zu (Admin=%s)',
    async (isAdmin) => {
      auth.isAuth = true
      auth.isAdmin = isAdmin
      await router.push('/settings')
      expect(router.currentRoute.value.name).toBe('Settings')
    },
  )

  it.each([false, true])(
    'waehlt bei Startseite und Login den passenden Bereich (Admin=%s)',
    async (isAdmin) => {
      auth.isAuth = true
      auth.isAdmin = isAdmin
      for (const path of ['/', '/login']) {
        await router.push(path)
        expect(router.currentRoute.value.name).toBe(isAdmin ? 'RegistrationRequest' : 'Dashboard')
      }
    },
  )

  it.each(['/', '/register', '/set-password?token=test'])(
    'laesst oeffentliche Seite %s ohne Login zu',
    async (path) => {
      await router.push(path)
      expect(router.currentRoute.value.fullPath).toBe(path)
    },
  )

  it('leitet Admins ueber /admin zur Anfragenverwaltung', async () => {
    auth.isAuth = auth.isAdmin = true
    await router.push('/admin')
    expect(router.currentRoute.value.path).toBe('/registrationrequest')
  })

  it('prueft die aktuelle Rolle auch nach einer Rollenaenderung', async () => {
    auth.isAuth = auth.isAdmin = true
    await router.push('/users')
    auth.isAdmin = false
    await router.push('/registrationrequest')
    expect(router.currentRoute.value.name).toBe('Dashboard')
  })
})
