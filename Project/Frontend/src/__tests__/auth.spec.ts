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
      {
        path: '/registrationrequest',
        name: 'RegistrationRequest',
        component: { template: '<div />' },
      },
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
      .mockResolvedValueOnce(
        new Response('<html>502</html>', { status: 502, headers: { 'Content-Type': 'text/html' } }),
      )
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Ungueltig' }), { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)

    expect(await apiFetch('/modules/1', { method: 'DELETE' })).toBeUndefined()
    expect(new Headers(fetchMock.mock.calls[0]![1].headers).get('Authorization')).toBe(
      'Bearer jwt-1',
    )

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
          new Response(
            JSON.stringify({ message: 'ok', token: 'jwt-2', private_key: 'pk', user: adminUser }),
            { status: 200 },
          ),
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
        new Response(
          JSON.stringify({
            message: 'ok',
            setPasswordToken: 't',
            setPasswordLink: '/set-password?token=t',
          }),
          {
            status: 200,
          },
        ),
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
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: 'Ungueltige Daten' }), { status: 401 }),
        ),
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

  it('[AUTH-08/09] blockiert eine leere Zugangsanfrage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ message: 'Gesendet', id: 1 }), { status: 201 }),
      )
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
    expect(items().every((li) => li.classes().includes('text-[var(--text-color-light)]'))).toBe(
      true,
    )

    // Teilweise erfuellt -> erfuellte gruen, Rest noch grau
    await input.setValue('Test1234')
    expect(items()[0]!.classes().includes('text-[var(--success-color)]/80')).toBe(true)
    expect(items()[3]!.classes().includes('text-[var(--text-color-light)]')).toBe(true)

    // Feld verlassen ohne Sonderzeichen -> fehlende Regel wird rot
    await input.trigger('blur')
    expect(items()[3]!.classes().includes('text-[var(--error-color)]/75')).toBe(true)

    // Sonderzeichen ergaenzen -> alle gruen
    await input.setValue('Test1234!')
    expect(items().every((li) => li.classes().includes('text-[var(--success-color)]/80'))).toBe(
      true,
    )
  })
})

describe('Sitzungswechsel und Zugangsanfrage', () => {
  it.each([200, 401])(
    '[AUTH-06] verwirft verspätete Antwort (%s) der vorherigen Sitzung',
    async (status) => {
      const auth = useAuthStore()
      auth.token = 'vorher'
      let resolve!: (response: Response) => void
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise<Response>((done) => {
              resolve = done
            }),
        ),
      )
      const old = apiFetch('/modules')
      auth.invalidateSession('vorher')
      auth.token = 'aktuell'
      auth.user = adminUser
      resolve(Response.json({ message: 'Antwort der früheren Sitzung' }, { status }))
      await expect(old).rejects.toThrow()
      expect(auth.token).toBe('aktuell')
      expect(auth.user).toEqual(adminUser)
    },
  )

  it('[AUTH-03/07] stellt ein Profil wieder her und widerruft nach Reload die Serversitzung', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ user: adminUser }))
      .mockResolvedValueOnce(Response.json({ message: 'Logged out' }))
    vi.stubGlobal('fetch', fetchMock)
    const auth = useAuthStore()
    sessionStorage.setItem('cadence.jwt', 'gespeichert')
    await auth.restoreSession()
    expect(new Headers(fetchMock.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe(
      'Bearer gespeichert',
    )
    expect(auth.user).toEqual(adminUser)
    expect(await auth.logout()).toBe(true)
    expect(auth.user).toBeNull()
    expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const logoutUrl = new URL(
      String(fetchMock.mock.calls[1]?.[0]),
      'http://localhost',
    )
    expect(logoutUrl.pathname).toBe('/api/auth/logout')
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('POST')
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get('Authorization')).toBe('Bearer gespeichert')
    expect(fetchMock.mock.calls[1]?.[1]?.body).toBeUndefined()
    expect(sessionStorage.length).toBe(0)
  })

  it.each([
    ['user', 201, 'Anfrage gesendet'],
    ['admin', 201, 'Anfrage gesendet'],
    ['user', 409, 'Bereits vorhanden'],
    ['user', 500, 'Versand fehlgeschlagen'],
  ])(
    '[AUTH-08] sendet Funktion %s öffentlich und behandelt HTTP %s',
    async (jobTitle, status, message) => {
      const { mockRequests, json, unexpected } = await import('./testRequests')
      const requests = mockRequests((request) => {
        if (request.path !== '/api/access-requests' || request.method !== 'POST')
          return unexpected(request)
        return json({ message, id: 1 }, status)
      })
      const router = makeRouter()
      await router.push('/register')
      const wrapper = mount(RegisterRequestView, { global: { plugins: [router] } })
      const fields = {
        Vorname: ' Anna ',
        Nachname: ' Muster ',
        'E-Mail-Adresse': 'anna@schule.ch',
        'Schule / Institution': ' BFS ',
      }
      for (const [placeholder, value] of Object.entries(fields)) {
        await wrapper.get(`[placeholder="${placeholder}"]`).setValue(value)
      }
      await wrapper.get('#jobTitle').setValue(jobTitle)
      await wrapper.get('form').trigger('submit')
      await flushPromises()

      expect(requests).toHaveLength(1)
      expect(requests[0]?.headers.has('Authorization')).toBe(false)
      expect(requests[0]?.body).toEqual({
        firstName: 'Anna',
        lastName: 'Muster',
        email: 'anna@schule.ch',
        institution: 'BFS',
        jobTitle,
        additionalInformation: '',
      })
      expect(wrapper.text()).toContain(message)
      expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
      if (status !== 201)
        expect(wrapper.get<HTMLInputElement>('[placeholder="Vorname"]').element.value).toBe(
          ' Anna ',
        )
      wrapper.unmount()
    },
  )

  it('[TECH-03] hält den Ladezustand bei einem älteren offenen Request und ignoriert dessen Fehler', async () => {
    const { loading, error, loadData } = useRequestState()
    const state = ref<string | null>(null)
    let rejectOld!: (error: Error) => void
    const old = loadData(
      state,
      () =>
        new Promise<string>((_, reject) => {
          rejectOld = reject
        }),
      'Alt',
    )
    await loadData(state, async () => 'Aktuell', 'Neu')
    expect(loading.value).toBe(true)
    rejectOld(new Error('Alter Fehler'))
    await old
    expect(state.value).toBe('Aktuell')
    expect(error.value).toBeNull()
    expect(loading.value).toBe(false)
  })
})

it.each([
  [400, { error: { message: 'Ungültige Eingabe' } }, 'Ungültige Eingabe'],
  [403, { error: 'Kein Zugriff' }, 'Kein Zugriff'],
  [404, { message: 'Nicht gefunden' }, 'Nicht gefunden'],
  [409, { message: 'Konflikt' }, 'Konflikt'],
  [429, { message: 'Zu viele Versuche' }, 'Zu viele Versuche'],
  [500, { message: 'Serverfehler' }, 'Serverfehler'],
  [501, { message: 'Nicht implementiert' }, 'Nicht implementiert'],
])(
  '[TECH-02] liefert Status und Text aus Antwort %s und behält die Sitzung',
  async (status, body, message) => {
    const auth = useAuthStore()
    auth.token = 'aktuell'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body, { status })))
    await expect(apiFetch('/modules')).rejects.toMatchObject({ name: 'ApiError', status, message })
    expect(auth.token).toBe('aktuell')
  },
)

it.each([
  'https://api.example.test',
  'https://api.example.test/api/',
  'https://api.example.test/api/auth///',
])('[TECH-01] normalisiert %s und erhält eigene Header', async (base) => {
  vi.resetModules()
  vi.stubEnv('VITE_API_URL', base)
  try {
    const { apiFetch: configuredFetch } = await import('@/api/api')
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)
    await expect(
      configuredFetch('/access-requests', {
        method: 'POST',
        authenticated: false,
        headers: { 'X-Request-Id': 'test' },
        body: '{}',
      }),
    ).resolves.toBeUndefined()
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://api.example.test/api/access-requests')
    const headers = new Headers(fetchMock.mock.calls[0]?.[1]?.headers)
    expect(headers.get('X-Request-Id')).toBe('test')
    expect(headers.get('Content-Type')).toBe('application/json')
    expect(headers.has('Authorization')).toBe(false)
  } finally {
    vi.unstubAllEnvs()
    vi.resetModules()
  }
})

it.each([401, 'network'] as const)('[AUTH-07] behandelt Logout-Fehler %s', async (failure) => {
  const fetchMock = vi.fn().mockResolvedValueOnce(
    Response.json({
      token: 'jwt-logout',
      private_key: 'fixture-private',
      user: adminUser,
    }),
  )
  if (failure === 'network') fetchMock.mockRejectedValueOnce(new Error('Netzwerk nicht erreichbar'))
  else
    fetchMock.mockResolvedValueOnce(
      Response.json({ error: 'Sitzung abgelaufen' }, { status: failure }),
    )
  vi.stubGlobal('fetch', fetchMock)

  const auth = useAuthStore()
  await expect(auth.login(adminUser.email, 'Beispiel123!')).resolves.toBe(true)
  expect(await auth.logout()).toBe(failure === 401)
  const loggedOut = failure === 401
  expect(auth.user).toEqual(loggedOut ? null : adminUser)
  expect(sessionStorage.getItem('cadence.jwt')).toBe(loggedOut ? null : 'jwt-logout')
  expect(auth.error).toBe(loggedOut ? null : 'Netzwerk nicht erreichbar')
  expect(fetchMock).toHaveBeenCalledTimes(2)
})

it(
  '[AUTH-02] sendet bei erneutem Absenden während der Anmeldung keinen zweiten POST',
  async () => {
    let finish!: (response: Response) => void
    const pending = new Promise<Response>((resolve) => { finish = resolve })
    const fetchMock = vi.fn()
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(Response.json({ error: 'Falsche Zugangsdaten' }, { status: 401 }))
    vi.stubGlobal('fetch', fetchMock)
    const router = makeRouter()
    await router.push('/login')
    const wrapper = mount(LoginView, { global: { plugins: [router] } })
    try {
      await wrapper.get('#email').setValue('anna@schule.test')
      await wrapper.get('#password').setValue('Beispiel123!')
      await wrapper.get('form').trigger('submit')
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined()
      await wrapper.get('form').trigger('submit')
      expect(fetchMock).toHaveBeenCalledTimes(1)

      finish(Response.json({ error: 'Falsche Zugangsdaten' }, { status: 401 }))
      await flushPromises()
      expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeUndefined()
      await wrapper.get('form').trigger('submit')
      await flushPromises()
      expect(fetchMock).toHaveBeenCalledTimes(2)
    } finally {
      wrapper.unmount()
    }
  },
)
