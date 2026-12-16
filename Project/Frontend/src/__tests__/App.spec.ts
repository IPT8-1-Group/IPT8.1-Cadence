import { describe, it, expect, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'
import AppBreadcrumb from '@/components/layout/AppBreadcrumb.vue'
import router from '@/router'
import { useAuthStore } from '@/stores/authStore.ts'
import type { UserRole } from '@/types/auth.ts'

const makeUser = (role: UserRole) => ({
  id: role === 'admin' ? 1 : 2,
  firstName: 'Test',
  lastName: 'User',
  email: `${role}@schule.ch`,
  institution: 'Schule',
  jobTitle: role,
  funktion: role,
  role,
  active: true,
  createdAt: '2026-01-01',
})

beforeEach(() => {
  setActivePinia(createPinia())
  sessionStorage.clear()
})

describe('App & Router', () => {
  it('rendert RouterView', async () => {
    const r = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div>Cadence</div>' } }],
    })
    await r.push('/')
    await r.isReady()
    expect(mount(App, { global: { plugins: [r] } }).text()).toContain('Cadence')
  })

  it('[AUTH-04] schuetzt Routen ohne Anmeldung und zeigt 404 fuer unbekannte Pfade', async () => {
    await router.push('/dashboard')
    await router.isReady()
    expect(router.currentRoute.value.name).toBe('Login')

    await router.push('/gibt-es-nicht')
    expect(router.currentRoute.value.name).toBe('NotFound')
  })

  it('[AUTH-05] trennt normale Benutzer und Admins bei Admin-Routen', async () => {
    const auth = useAuthStore()
    auth.token = 'tok'
    auth.user = makeUser('user')
    await router.push('/users')
    expect(router.currentRoute.value.name).toBe('Dashboard')

    auth.user = makeUser('admin')
    await router.push('/users')
    expect(router.currentRoute.value.name).toBe('Users')
  })
})

describe('AppBreadcrumb', () => {
  function createBreadcrumbRouter() {
    return createRouter({
      history: createMemoryHistory(),
      routes: [
        { name: 'Dashboard', path: '/dashboard', component: { template: '<div />' } },
        { name: 'Modules', path: '/modules', component: { template: '<div />' } },
        { name: 'ModuleDetail', path: '/moduledetail/:id', component: { template: '<div />' } },
        { name: 'OutlinePlanning', path: '/outlinePlanning/:id', component: { template: '<div />' } },
        { name: 'DetailedPlanning', path: '/detailedplanning/:id', component: { template: '<div />' } },
      ],
    })
  }

  it('bleibt auf Hauptseiten ohne Unterebene ausgeblendet', async () => {
    const r = createBreadcrumbRouter()
    for (const path of ['/dashboard', '/modules']) {
      await r.push(path)
      await r.isReady()
      const wrapper = mount(AppBreadcrumb, { global: { plugins: [r] } })
      expect(wrapper.find('nav').exists()).toBe(false)
    }
  })

  it('zeigt den Pfad fuer Uebersicht, Grobplanung und Feinplanung mit Pfeilen', async () => {
    const r = createBreadcrumbRouter()

    await r.push('/moduledetail/5')
    await r.isReady()
    const detail = mount(AppBreadcrumb, { global: { plugins: [r] } })
    expect(detail.findAll('a').map((l) => l.attributes('href'))).toEqual(['/modules'])
    expect(detail.findAll('i.fa-chevron-right')).toHaveLength(1)

    await r.push('/detailedplanning/5')
    const fein = mount(AppBreadcrumb, { global: { plugins: [r] } })
    expect(fein.text()).toContain('Feinplanung')
    expect(fein.findAll('a').map((l) => l.attributes('href'))).toEqual(['/modules', '/moduledetail/5'])
    expect(fein.findAll('i.fa-chevron-right')).toHaveLength(2)
  })

  it('navigiert beim Klick auf einen Breadcrumb-Link zurueck', async () => {
    const r = createBreadcrumbRouter()
    await r.push('/outlinePlanning/7')
    await r.isReady()

    const wrapper = mount(AppBreadcrumb, { global: { plugins: [r] } })
    await wrapper.find('a[href="/moduledetail/7"]').trigger('click')
    await flushPromises()
    expect(r.currentRoute.value.path).toBe('/moduledetail/7')
  })
})
