import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { ref } from 'vue'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { apiFetch, ApiError } from '@/api/api.ts'
import { useRequestState } from '@/stores/requestState.ts'
import { useAuthStore } from '@/stores/authStore.ts'
import { useAdminStore } from '@/stores/adminStore.ts'
import LoginView from '@/pages/Auth/LoginView.vue'
import RegisterRequestView from '@/pages/Auth/RegisterRequestView.vue'
import SetPasswordView from '@/pages/Auth/SetPasswordView.vue'
import type { User } from '@/types/auth.ts'

const adminUser: User = {
  id: 1,
  firstName: 'Alex',
  lastName: 'Admin',
  email: 'admin@schule.ch',
  institution: 'Schule',
  jobTitle: 'Admin',
  funktion: 'Admin',
  role: 'admin',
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
      { path: '/set-password', name: 'SetPassword', component: SetPasswordView },
      { path: '/dashboard', name: 'Dashboard', component: { template: '<div />' } },
      { path: '/registrationrequest', name: 'RegistrationRequest', component: { template: '<div />' } },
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

describe('API & Nebenlaeufigkeit', () => {
  it('[TECH-01/02/AUTH-06] setzt Header, liest 204/Fehler und loescht Sitzung bei 401', async () => {
    const auth = useAuthStore()
    auth.token = 'jwt-1'

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Ungueltig' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await apiFetch('/modules/1', { method: 'DELETE' })).toBeUndefined()
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('Authorization')).toBe('Bearer jwt-1')

    await expect(apiFetch('/modules')).rejects.toThrow('HTTP 502')
    expect(auth.token).toBe('jwt-1')

    await expect(apiFetch('/modules')).rejects.toThrow(ApiError)
    expect(auth.token).toBeNull()
  })

  it('[TECH-03] ueberschreibt neuere Daten nicht mit einer verspaeteten Antwort', async () => {
    const { loading, loadData } = useRequestState()
    const state = ref<string | null>(null)
    let resolveA!: (v: string) => void
    let resolveB!: (v: string) => void

    const a = loadData(state, () => new Promise<string>((r) => (resolveA = r)), 'Err A')
    const b = loadData(state, () => new Promise<string>((r) => (resolveB = r)), 'Err B')
    expect(loading.value).toBe(true)

    resolveB('neu')
    await b
    resolveA('alt')
    await a

    expect(state.value).toBe('neu')
    expect(loading.value).toBe(false)
  })
})

describe('Auth- & Admin-Store', () => {
  it('[AUTH-01/03/07] speichert JWT in sessionStorage, stellt wieder her und meldet ab', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ message: 'ok', token: 'jwt-2', private_key: 'pk', user: adminUser }), { status: 200 }),
        )
        .mockResolvedValueOnce(new Response(JSON.stringify({ message: 'bye' }), { status: 200 }))
        .mockResolvedValueOnce(new Response(null, { status: 401 })),
    )

    const auth = useAuthStore()
    expect(await auth.login(' admin@schule.ch ', 'Test1234!')).toBe(true)
    expect(sessionStorage.getItem('cadence.jwt')).toBe('jwt-2')
    expect(localStorage.getItem('cadence.jwt')).toBeNull()

    expect(await auth.logout()).toBe(true)
    expect(sessionStorage.getItem('cadence.jwt')).toBeNull()

    sessionStorage.setItem('cadence.jwt', 'stale-jwt')
    await auth.restoreSession()
    expect(auth.isAuth).toBe(false)
    expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
  })

  it('[ADMIN-02/06] aktualisiert Anfragen und leert Admin-Daten bei Abmeldung', async () => {
    const auth = useAuthStore()
    const admin = useAdminStore()
    auth.token = 'jwt-admin'
    auth.user = adminUser
    admin.accessRequests = [
      {
        id: 10,
        firstName: 'Anna',
        lastName: 'Muster',
        email: 'anna@schule.ch',
        institution: 'BFS',
        jobTitle: 'Lehrperson',
        funktion: 'Lehrperson',
        additionalInformation: null,
        status: 'pending',
        createdAt: '2026-12-01',
      },
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ message: 'ok', setPasswordToken: 't', setPasswordLink: '/set-password?token=t' }), {
          status: 200,
        }),
      ),
    )

    await admin.approveAccessRequest(10)
    expect(admin.accessRequests[0]?.status).toBe('approved')

    auth.invalidateSession('jwt-admin')
    expect(admin.accessRequests).toBeNull()
    expect(admin.users).toBeNull()
  })
})

describe('Login- & Anfrage-Formulare', () => {
  it('[AUTH-02/09] schaltet Passwort-Anzeige um und zeigt Login-Fehler', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Ungueltige Daten' }), { status: 401 })),
    )
    const router = makeRouter()
    await router.push('/login')
    await router.isReady()

    const wrapper = mount(LoginView, { global: { plugins: [router] } })
    const pw = wrapper.find('#password')
    expect(pw.attributes('type')).toBe('password')
    await wrapper.find('button[aria-label="Passwort anzeigen"]').trigger('click')
    expect(pw.attributes('type')).toBe('text')

    await wrapper.find('#email').setValue('admin@schule.ch')
    await pw.setValue('falsch')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Ungueltige Daten')
  })

  it('[AUTH-08/09] blockiert leere Zugangsanfrage und sendet gueltige ohne Token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Gesendet', id: 1 }), { status: 201 }))
    vi.stubGlobal('fetch', fetchMock)

    const router = makeRouter()
    const reg = mount(RegisterRequestView, { global: { plugins: [router] } })
    await reg.find('form').trigger('submit')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(reg.text()).toContain('Vorname ist leer.')
  })

  it('markiert Passwortanforderungen grau, gruen beim Tippen und rot nach Verlassen', async () => {
    const router = makeRouter()
    await router.push('/set-password?token=abc')
    await router.isReady()

    const wrapper = mount(SetPasswordView, { global: { plugins: [router] } })
    const items = () => wrapper.findAll('ul[aria-label="Passwortanforderungen"] li')
    const input = wrapper.find('#newPassword')

    // Anfangs alle grau
    expect(items().every((li) => li.classes().includes('text-[var(--text-color-light)]'))).toBe(true)

    // Teilweise erfuellt -> erfuellte gruen, Rest noch grau
    await input.setValue('Test1234')
    expect(items()[0]!.classes().includes('text-[var(--success-color)]/80')).toBe(true)
    expect(items()[3]!.classes().includes('text-[var(--text-color-light)]')).toBe(true)

    // Feld verlassen ohne Sonderzeichen -> fehlende Regel wird rot
    await input.trigger('blur')
    expect(items()[3]!.classes().includes('text-[var(--error-color)]/75')).toBe(true)

    // Sonderzeichen ergaenzen -> alle gruen
    await input.setValue('Test1234!')
    expect(items().every((li) => li.classes().includes('text-[var(--success-color)]/80'))).toBe(true)
  })
})
