import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { getThemePreference, applyThemePreference } from '@/utils/theme.ts'
import { notification, undoNotification } from '@/utils/notification.ts'
import { showUndoableAction } from '@/utils/undoableAction.ts'
import { useAuthStore } from '@/stores/authStore.ts'
import SettingsView from '@/pages/Settings/SettingsView.vue'

beforeEach(() => {
  setActivePinia(createPinia())
  localStorage.clear()
  notification.value = null
})

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  notification.value = null
})

describe('Theme & Benachrichtigungen', () => {
  it('[SET-03] speichert Theme, setzt data-theme und faellt bei ungueltigem Wert auf light zurueck', () => {
    localStorage.setItem('cadence-theme', 'kaputt')
    expect(getThemePreference()).toBe('light')

    applyThemePreference('dark')
    expect(localStorage.getItem('cadence-theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('[GROB-11/UI-03] bricht Commit bei Undo vor 6s ab und rollt bei Fehler nach 6s zurueck', async () => {
    vi.useFakeTimers()
    const commit1 = vi.fn().mockResolvedValue(undefined)
    const undo1 = vi.fn()

    showUndoableAction({
      message: 'Entfernt',
      undoMessage: 'Zurueck',
      undo: undo1,
      commit: commit1,
    })
    await vi.advanceTimersByTimeAsync(5999)
    await undoNotification()
    await vi.advanceTimersByTimeAsync(10)
    expect(undo1).toHaveBeenCalledTimes(1)
    expect(commit1).not.toHaveBeenCalled()

    const commit2 = vi.fn().mockRejectedValue(new Error('Speichern fehlgeschlagen'))
    const undo2 = vi.fn()
    showUndoableAction({
      message: 'Entfernt 2',
      undoMessage: 'Zurueck 2',
      undo: undo2,
      commit: commit2,
    })
    await vi.advanceTimersByTimeAsync(6000)
    expect(commit2).toHaveBeenCalledTimes(1)
    expect(undo2).toHaveBeenCalledTimes(1)
    expect(notification.value?.message).toBe('Speichern fehlgeschlagen')
  })
})

describe('Einstellungen Passwortaenderung', () => {
  it('[SET-01/02] validiert lokal und sendet bei gueltiger Eingabe POST /auth/change-password', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ message: 'Geaendert' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/settings', component: SettingsView },
        { path: '/login', name: 'Login', component: { template: '<div />' } },
      ],
    })
    await router.push('/settings')
    await router.isReady()

    const wrapper = mount(SettingsView, {
      global: { plugins: [router], stubs: { AppNavbar: true, AuthNavbar: true } },
    })

    const auth = useAuthStore()
    auth.token = 'current-jwt'
    sessionStorage.setItem('cadence.jwt', 'current-jwt')
    const inputs = wrapper.findAll('input[type="password"]')
    const submitBtn = () =>
      wrapper.findAll('button').find((b) => b.text().includes('Passwort ändern'))!

    // Zu kurz -> kein Request
    await inputs[0]!.setValue('Alt12345!')
    await inputs[1]!.setValue('kurz')
    await inputs[2]!.setValue('kurz')
    await submitBtn().trigger('click')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('mindestens 8 Zeichen')

    // Abweichende Bestaetigung -> kein Request
    await inputs[1]!.setValue('Neu12345!')
    await inputs[2]!.setValue('Anders123!')
    await submitBtn().trigger('click')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('stimmen nicht überein')

    // Gueltig -> 1x POST
    await inputs[2]!.setValue('Neu12345!')
    await submitBtn().trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(auth.token).toBeNull()
    expect(sessionStorage.getItem('cadence.jwt')).toBeNull()
    expect(router.currentRoute.value.name).toBe('Login')
    expect(router.currentRoute.value.query.reason).toBe('password-changed')
    wrapper.unmount()
  })
})

it('[SET-03] folgt der OS-Farbe nur im Systemmodus und entfernt den Listener', () => {
  let matches = false
  const subscribers = new Set<() => void>()
  const media = {
    get matches() {
      return matches
    },
    addEventListener: (_: string, listener: () => void) => subscribers.add(listener),
    removeEventListener: (_: string, listener: () => void) => subscribers.delete(listener),
  }
  vi.spyOn(window, 'matchMedia').mockReturnValue(media as unknown as MediaQueryList)
  applyThemePreference('system')
  expect(document.documentElement.style.colorScheme).toBe('light')
  matches = true
  subscribers.forEach((listener) => listener())
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(document.documentElement.style.colorScheme).toBe('dark')
  applyThemePreference('light')
  expect(subscribers.size).toBe(0)
  expect(localStorage.getItem('cadence-theme')).toBe('light')
})

it('[SET-04] zeigt die Profil-E-Mail schreibgeschützt und entfernt die Navigationslistener', async () => {
  const { useAuthStore } = await import('@/stores/authStore')
  const auth = useAuthStore()
  auth.token = 'settings-token'
  auth.user = {
    id: 2,
    role: 'user',
    email: 'anna@schule.test',
    firstName: 'Anna',
    lastName: 'Muster',
    active: true,
    institution: 'BFS',
    jobTitle: 'Lehrperson',
    funktion: 'Lehrperson',
  }
  const added = vi.spyOn(window, 'addEventListener')
  const removed = vi.spyOn(window, 'removeEventListener')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/settings', component: SettingsView }],
  })
  await router.push('/settings')
  const wrapper = mount(SettingsView, {
    global: { plugins: [router], stubs: { AppNavbar: true } },
  })
  const email = wrapper.get<HTMLInputElement>('#email').element
  expect(email.value).toBe('anna@schule.test')
  expect(email.readOnly).toBe(true)
  expect(email.disabled).toBe(true)
  expect(wrapper.get<HTMLInputElement>('#role').element.value).toBe('Lehrperson')
  await wrapper.get('a[href="#security"]').trigger('click')
  expect(window.location.hash).toBe('#security')
  wrapper.unmount()
  for (const type of ['scroll', 'resize']) {
    const listener = added.mock.calls.find(([event]) => event === type)?.[1]
    expect(listener).toBeDefined()
    expect(removed).toHaveBeenCalledWith(type, listener)
  }
  window.history.replaceState(null, '', window.location.pathname)
})
