import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from '../App.vue'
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

  it('leitet ohne Login auf /login weiter', async () => {
    await router.push('/dashboard')
    await router.isReady()
    expect(router.currentRoute.value.name).toBe('Login')
  })

  it('trennt normale Benutzer und Admins bei Admin-Routen', async () => {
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
