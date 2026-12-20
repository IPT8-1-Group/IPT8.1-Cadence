import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import UsersView from '@/pages/Admin/UsersView.vue'
import RegistrationRequestsView from '@/pages/Admin/RegistrationRequestsView.vue'
import { useAdminStore } from '@/stores/adminStore'
import { useAuthStore } from '@/stores/authStore'
import type { AccessRequest } from '@/types/accessRequest'
import type { User } from '@/types/auth'
import { json, mockRequests, unexpected } from './testRequests'

enableAutoUnmount(afterEach)
const admin: User = {
  id: 1,
  firstName: 'Alex',
  lastName: 'Admin',
  email: 'alex@schule.test',
  active: true,
  institution: 'BFS',
  jobTitle: 'Verwaltung',
  funktion: 'Verwaltung',
  role: 'admin',
  createdAt: '2026-12-01',
}
const anna: User = {
  ...admin,
  id: 2,
  firstName: 'Anna',
  lastName: 'Muster',
  email: 'anna@schule.test',
  role: 'user',
}

beforeEach(() => {
  setActivePinia(createPinia())
  const auth = useAuthStore()
  auth.token = 'admin-session'
  auth.user = admin
})
afterEach(() => vi.unstubAllGlobals())

const options = { global: { stubs: { AuthNavbar: true, teleport: true } } }
const button = (wrapper: VueWrapper, name: string) =>
  wrapper.findAll('button').find((candidate) => candidate.text() === name)!
function access(id: number, firstName: string, status: AccessRequest['status']): AccessRequest {
  return {
    id,
    firstName,
    lastName: 'Muster',
    institution: 'BFS',
    jobTitle: 'Lehrperson',
    funktion: 'Lehrperson',
    createdAt: '2026-12-01',
    status,
    email: `${firstName.toLowerCase()}@schule.test`,
    additionalInformation: null,
  }
}

describe('Zugangsanfragen', () => {
  it('[ADMIN-01] aktualisiert Filter, Auswahl und offenen Zähler', async () => {
    mockRequests(() => json([access(7, 'Anna', 'pending'), access(8, 'Berta', 'approved')]))
    const wrapper = mount(RegistrationRequestsView, options)
    await flushPromises()
    expect(wrapper.get('[data-selected="true"]').text()).toContain('Anna')
    expect(button(wrapper, 'Offen (1)').exists()).toBe(true)
    expect(wrapper.text()).toContain('Keine Angaben')
    await button(wrapper, 'Genehmigt').trigger('click')
    expect(wrapper.get('[data-selected="true"]').text()).toContain('Berta')
    expect(wrapper.text()).toContain('berta@schule.test')
    await wrapper.get('[placeholder="Anfragen suchen ..."]').setValue('niemand')
    expect(wrapper.find('[data-selected="true"]').exists()).toBe(false)
  })

  it.each(['approve', 'reject'])(
    '[ADMIN-02] sendet %s an die gewählte ID und behält bei Fehler die offene Anfrage',
    async (action) => {
      let fail = true
      const requests = mockRequests((request) => {
        if (request.method === 'GET' && request.path === '/api/admin/access-requests') {
          return json([access(7, 'Anna', 'pending'), access(8, 'Berta', 'pending')])
        }
        if (
          request.method === 'POST' &&
          request.path === `/api/admin/access-requests/7/${action}`
        ) {
          if (fail) return json({ error: 'Aktion fehlgeschlagen' }, 500)
          return json({
            message: 'OK',
            setPasswordLink: '/set-password?token=test-link',
            setPasswordToken: 'test-link',
          })
        }
        return unexpected(request)
      })
      const wrapper = mount(RegistrationRequestsView, options)
      await flushPromises()
      const name = action === 'approve' ? 'Genehmigen' : 'Ablehnen'
      await button(wrapper, name).trigger('click')
      await flushPromises()
      expect(wrapper.text()).toContain('Aktion fehlgeschlagen')
      expect(button(wrapper, 'Offen (2)').exists()).toBe(true)
      fail = false
      await button(wrapper, name).trigger('click')
      await flushPromises()
      expect(button(wrapper, 'Offen (1)').exists()).toBe(true)
      expect(wrapper.get('[data-selected="true"]').text()).toContain('Berta')
      expect(wrapper.text()).not.toContain('test-link')
      expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(2)
    },
  )
})

describe('Benutzerverwaltung', () => {
  it('[ADMIN-03] filtert numerische Aktivwerte und verwendet die E-Mail als Namensersatz', async () => {
    mockRequests(() =>
      json([
        { ...anna, firstName: null, lastName: null, active: 0 },
        { ...admin, active: 1 },
      ]),
    )
    const wrapper = mount(UsersView, options)
    await flushPromises()
    await button(wrapper, 'Deaktiviert').trigger('click')
    expect(wrapper.get('[data-selected="true"]').text()).toContain(anna.email)
    expect(wrapper.text()).not.toContain(admin.email)
    await wrapper.get('[placeholder="Benutzer suchen ..."]').setValue('unbekannt')
    expect(wrapper.find('[data-selected="true"]').exists()).toBe(false)
  })

  it('[ADMIN-04] erstellt über den Admin-Endpunkt und erhält bei Konflikt den Entwurf', async () => {
    const users = [admin]
    const requests = mockRequests((request) => {
      if (request.path !== '/api/admin/users') return unexpected(request)
      if (request.method === 'GET') return json(users)
      if (users.length === 1 && request.body && (request.body as User).email === anna.email) {
        users.push(anna)
        return json({ message: 'Erstellt', id: anna.id }, 201)
      }
      return json({ error: 'E-Mail bereits vorhanden' }, 409)
    })
    const wrapper = mount(UsersView, options)
    await flushPromises()
    await button(wrapper, 'Benutzer erstellen').trigger('click')
    const form = wrapper.get('[role="dialog"]')
    const email = form.get<HTMLInputElement>('input[type="email"]')
    const password = form.get<HTMLInputElement>('input[type="password"]')
    await email.setValue(admin.email)
    await password.setValue('Beispiel123!')
    await form.trigger('submit')
    await flushPromises()
    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1)
    expect(wrapper.get('[role=dialog]').text()).toContain('E-Mail bereits vorhanden')
    expect(email.element.value).toBe(admin.email)
    await email.setValue(anna.email)
    await form.trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.get('[data-selected="true"]').text()).toContain('Anna')
    const posts = requests.filter(({ method }) => method === 'POST')
    expect(posts).toHaveLength(2)
    expect(posts[1]?.headers.get('Authorization')).toBe('Bearer admin-session')
    expect(posts[1]?.body).toMatchObject({
      email: anna.email,
      password: 'Beispiel123!',
      role: 'user',
    })
    expect(useAuthStore().user?.id).toBe(admin.id)
  })

  it('[ADMIN-05] bricht Bearbeiten ab, speichert getrimmt und schaltet nur das gewählte Konto um', async () => {
    let user = { ...anna }
    const requests = mockRequests((request) => {
      if (request.method === 'GET') return json([user, admin])
      if (request.method === 'PATCH' && request.path === '/api/admin/users/2') {
        user = { ...user, ...(request.body as Partial<User>) }
        return json(user)
      }
      return unexpected(request)
    })
    const wrapper = mount(UsersView, options)
    await flushPromises()
    await button(wrapper, 'Bearbeiten').trigger('click')
    await button(wrapper, 'Abbrechen').trigger('click')
    expect(requests.map(({ method }) => method)).toEqual(['GET'])
    await button(wrapper, 'Bearbeiten').trigger('click')
    const inputs = wrapper
      .findAll<HTMLInputElement>('input')
      .filter(({ element }) => element.value === 'Anna')
    await inputs[0]!.setValue('  Anja  ')
    await button(wrapper, 'Speichern').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-selected="true"]').text()).toContain('Anja')
    await button(wrapper, 'Deaktivieren').trigger('click')
    await flushPromises()
    expect(button(wrapper, 'Aktivieren').exists()).toBe(true)
    const patches = requests.filter(({ method }) => method === 'PATCH')
    expect(patches.map(({ path }) => path)).toEqual(['/api/admin/users/2', '/api/admin/users/2'])
    expect(patches[0]?.body).toMatchObject({ firstName: 'Anja', lastName: 'Muster', role: 'user' })
    expect(patches[1]?.body).toEqual({ active: false })
  })
})

it.each([
  { role: 'user', active: true },
  { role: 'admin', active: false },
] as const)(
  '[ADMIN-06] entzieht Adminzustand nach eigener Änderung (%o) und ignoriert alte Listen',
  async (changes) => {
    let finish!: (response: Response) => void
    mockRequests((request) => {
      if (request.method === 'GET' && request.path === '/api/admin/users') {
        return new Promise<Response>((resolve) => {
          finish = resolve
        })
      }
      if (request.method === 'PATCH' && request.path === '/api/admin/users/1') {
        return json({ ...admin, ...changes })
      }
      return unexpected(request)
    })
    const store = useAdminStore()
    const auth = useAuthStore()
    store.users = [admin]
    const oldList = store.getUsers()
    await store.updateUser(1, changes)
    finish(json([admin, anna]))
    await oldList
    expect(auth.isAdmin).toBe(false)
    expect(auth.isAuth).toBe(changes.active)
    expect(auth.user?.role ?? null).toBe(changes.active ? 'user' : null)
    expect(store.users).toBeNull()
  },
)
