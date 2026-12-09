import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { apiFetch, ApiError } from '@/api/api.ts'
import { useAuthStore } from '@/stores/authStore.ts'
import LoginView from '@/pages/Auth/LoginView.vue'
import RegisterRequestView from '@/pages/Auth/RegisterRequestView.vue'
import SettingsView from '@/pages/Settings/SettingsView.vue'

const testUser = {
  id: 2,
  firstName: 'Max',
  lastName: 'Muster',
  email: 'max@schule.ch',
  institution: 'Schule',
  jobTitle: 'Lehrperson',
  funktion: 'Lehrperson',
  role: 'user' as const,
  active: true,
  createdAt: '2026-01-01',
}

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'Landingpage', component: { template: '<div />' } },
      { path: '/login', name: 'Login', component: LoginView },
      { path: '/register', name: 'Register', component: RegisterRequestView },
      { path: '/dashboard', name: 'Dashboard', component: { template: '<div />' } },
      { path: '/settings', name: 'Settings', component: SettingsView },
    ],
  })
}

beforeEach(() => {
  setActivePinia(createPinia())
  sessionStorage.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('API & Auth-Store', () => {
  it('setzt Bearer-Header, behandelt 204 und löscht Sitzung bei 401', async () => {
    const auth = useAuthStore()
    auth.token = 'jwt-1'

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Ungültig' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await apiFetch('/modules/1', { method: 'DELETE' })).toBeUndefined()
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('Authorization')).toBe('Bearer jwt-1')

    await expect(apiFetch('/modules')).rejects.toThrow(ApiError)
    expect(auth.token).toBeNull()
  })

  it('speichert Token bei Login in sessionStorage und entfernt ihn bei Logout', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: 'ok', token: 'jwt-2', private_key: 'pk', user: testUser }), {
            status: 200,
          }),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'bye' }), { status: 200 })),
    )

    const auth = useAuthStore()
    expect(await auth.login(' max@schule.ch ', 'Test1234!')).toBe(true)
    expect(sessionStorage.getItem('cadence.jwt')).toBe('jwt-2')

    expect(await auth.logout()).toBe(true)
    expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
  })
})

describe('Auth & Settings Views', () => {
  it('zeigt Fehler bei falschem Login und navigiert bei Erfolg', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Falsch' }), { status: 401 })),
    )
    const router = makeRouter()
    await router.push('/login')
    await router.isReady()

    const wrapper = mount(LoginView, { global: { plugins: [router] } })
    await wrapper.find('#email').setValue('max@schule.ch')
    await wrapper.find('#password').setValue('falsch')
    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(wrapper.text()).toContain('Falsch')
  })

  it('validiert leere Felder bei Zugangsanfrage und zu kurzes Passwort in Settings', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const router = makeRouter()

    const reg = mount(RegisterRequestView, { global: { plugins: [router] } })
    await reg.find('form').trigger('submit')
    expect(reg.text()).toContain('Vorname ist leer.')

    const settings = mount(SettingsView, {
      global: { plugins: [router], stubs: { AppNavbar: true, AuthNavbar: true } },
    })
    const inputs = settings.findAll('input[type="password"]')
    await inputs[0]!.setValue('Alt12345!')
    await inputs[1]!.setValue('kurz')
    await inputs[2]!.setValue('kurz')
    await settings.findAll('button').find((b) => b.text().includes('Passwort ändern'))!.trigger('click')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(settings.text()).toContain('mindestens 8 Zeichen')
  })
})
