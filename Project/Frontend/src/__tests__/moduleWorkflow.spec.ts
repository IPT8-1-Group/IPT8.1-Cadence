import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import ModulesView from '@/pages/Modules/ModulesView.vue'
import { notification } from '@/utils/notification'
import { json, mockRequests, unexpected } from './testRequests'

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  notification.value = null
})
afterEach(() => vi.unstubAllGlobals())

const existing = {
  id: 1,
  code: 'M306',
  title: 'Projektarbeit',
  description: 'Alt',
  courseCount: 0,
  learningObjectives: ['Planen'],
  externalUrl: null,
  assessments: [],
  createdAt: null,
  updatedAt: null,
  statistics: { courseCount: 0, dayCount: 0, detailedEntryCount: 0 },
}

async function setup(learningFailures = 0) {
  const modules = [{ ...existing }]
  const requests = mockRequests((request) => {
    const { path, method, body } = request
    if (path === '/api/modules') {
      if (method === 'GET')
        return json({ data: modules, pagination: { page: 1, pageSize: 20, total: modules.length } })
      if (method === 'POST') {
        const created = {
          ...existing,
          ...(body as Partial<typeof existing>),
          id: modules.length + 1,
          learningObjectives: [],
        }
        modules.push(created)
        return json({ data: created }, 201)
      }
    }
    if (path === '/api/modules/1' && method === 'GET') return json({ data: modules[0] })
    if (path === '/api/modules/1' && method === 'PATCH') {
      return json({ error: 'Modulnummer bereits vergeben' }, 409)
    }
    if (method === 'PUT' && /^\/api\/modules\/\d+\/learning-objectives$/.test(path)) {
      if (learningFailures > 0) {
        learningFailures--
        return json({ error: 'Lernziele nicht gespeichert' }, 500)
      }
      return new Response(null, { status: 204 })
    }
    return unexpected(request)
  })
  const empty = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/modules', component: ModulesView },
      { path: '/moduleDetail/:id', component: empty },
      { path: '/outlinePlanning/:id', component: empty },
    ],
  })
  await router.push('/modules')
  const wrapper = mount(ModulesView, {
    global: { plugins: [router], stubs: { AppNavbar: true, teleport: true } },
  })
  await flushPromises()
  return { wrapper, requests, router }
}

async function fillModule(wrapper: VueWrapper) {
  await wrapper
    .findAll('button')
    .find((item) => item.text() === 'Neues Modul')!
    .trigger('click')
  const dialog = wrapper.get('[role="dialog"]')
  await dialog.get('[placeholder="z. B. M321"]').setValue('M321')
  await dialog.get('[placeholder="z. B. Verteilte Systeme"]').setValue('Verteilte Systeme')
  await dialog
    .get('[placeholder="z. B. REST-Schnittstellen anwenden"]')
    .setValue('  APIs einsetzen  ')
  await dialog
    .findAll('div')
    .reverse()
    .find((item) => item.text() === 'Lernziel hinzufügen')!
    .trigger('click')
  await wrapper
    .get('[role="dialog"]')
    .findAll('[placeholder="z. B. REST-Schnittstellen anwenden"]')[1]!
    .setValue('Daten modellieren')
  return wrapper.get('[role="dialog"]')
}

it('[MOD-03] erstellt ein Modul und sendet Lernziele in Reihenfolge an die neue ID', async () => {
  const { wrapper, requests } = await setup()
  await (await fillModule(wrapper)).trigger('submit')
  await flushPromises()
  expect(
    requests
      .filter(({ method }) => method !== 'GET')
      .map(({ method, path, body }) => ({ method, path, body })),
  ).toEqual([
    {
      method: 'POST',
      path: '/api/modules',
      body: { code: 'M321', title: 'Verteilte Systeme', description: '' },
    },
    {
      method: 'PUT',
      path: '/api/modules/2/learning-objectives',
      body: { learningObjectives: ['APIs einsetzen', 'Daten modellieren'] },
    },
  ])
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  expect(wrapper.text()).toContain('M321 - Verteilte Systeme')
})

it('[MOD-04] erhält nach fehlgeschlagenem Lernziel-PUT beide Eingaben', async () => {
  const { wrapper, requests } = await setup(1)
  const dialog = await fillModule(wrapper)
  await dialog.trigger('submit')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'PUT')?.path).toBe(
    '/api/modules/2/learning-objectives',
  )
  expect(
    wrapper
      .get('[role="dialog"]')
      .findAll<HTMLInputElement>('[placeholder="z. B. REST-Schnittstellen anwenden"]')
      .map(({ element }) => element.value),
  ).toEqual(['  APIs einsetzen  ', 'Daten modellieren'])
})

it('[MOD-04] wiederholt das Lernziel-PUT ohne einen zweiten Modul-POST', async () => {
  const { wrapper, requests } = await setup(1)
  const dialog = await fillModule(wrapper)
  await dialog.trigger('submit')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'PUT')?.path).toBe(
    '/api/modules/2/learning-objectives',
  )
  const retryDialog = wrapper.get('[role="dialog"]')
  expect(retryDialog.get('[placeholder="z. B. M321"]').attributes('disabled')).toBeDefined()
  const objective = retryDialog.get('[placeholder="z. B. REST-Schnittstellen anwenden"]')
  await objective.setValue('API-Fehler behandeln')
  await retryDialog.trigger('submit')
  await flushPromises()
  expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1)
  const puts = requests.filter(({ method }) => method === 'PUT')
  expect(puts.map(({ path }) => path)).toEqual([
    '/api/modules/2/learning-objectives',
    '/api/modules/2/learning-objectives',
  ])
  expect(puts[1]?.body).toEqual({ learningObjectives: ['API-Fehler behandeln', 'Daten modellieren'] })
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
})

it('[MOD-06/09] öffnet die Menüaktion ohne Kartennavigation und erhält Entwurf bei PATCH-Konflikt', async () => {
  const { wrapper, requests, router } = await setup()
  await wrapper.get('button[aria-label="Modul bearbeiten"]').trigger('click')
  await flushPromises()
  await wrapper
    .findAll('[role="menuitem"]')
    .find((item) => item.text() === 'Moduldaten bearbeiten')!
    .trigger('click')
  await flushPromises()
  expect(router.currentRoute.value.path).toBe('/modules')
  const dialog = wrapper.get('[role="dialog"]')
  const title = dialog
    .findAll<HTMLInputElement>('input')
    .find(({ element }) => element.value === existing.title)!
  await title.setValue('Projektarbeit neu')
  await dialog.trigger('submit')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'PATCH')).toMatchObject({
    path: '/api/modules/1',
    body: { title: 'Projektarbeit neu' },
  })
  expect(wrapper.get('[role=dialog]').text()).toContain('Modulnummer bereits vergeben')
  expect(title.element.value).toBe('Projektarbeit neu')
})

it('[MOD-04] zeigt den Lernziel-Fehler im Erstellungsdialog', async () => {
  const { wrapper } = await setup(1)
  await (await fillModule(wrapper)).trigger('submit')
  await flushPromises()
  expect(wrapper.get('[role="dialog"]').text()).toContain('Lernziele nicht gespeichert')
})

it('[MOD-07] speichert die Beschreibung und setzt das entfernte Lernziel an seiner Position wieder ein', async () => {
  const { default: ModuleDetailView } = await import('@/pages/Modules/ModuleDetailView.vue')
  const detail = { ...existing, learningObjectives: ['Planen', 'Entwickeln', 'Testen'] }
  const requests = mockRequests((request) => {
    if (request.path === '/api/modules/1' && request.method === 'GET') return json({ data: detail })
    if (request.path === '/api/modules/1' && request.method === 'PATCH') {
      return json({ data: { ...detail, ...(request.body as Partial<typeof detail>) } })
    }
    if (request.path === '/api/modules/1/learning-objectives' && request.method === 'PUT') {
      return json({ error: 'Lernziele nicht verfügbar' }, 501)
    }
    return unexpected(request)
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/moduledetail/:id', component: ModuleDetailView },
      { path: '/modules', component: { template: '<div />' } },
      { path: '/outlinePlanning/:id', component: { template: '<div />' } },
      { path: '/detailedplanning/:id', component: { template: '<div />' } },
    ],
  })
  await router.push('/moduledetail/1')
  const wrapper = mount(ModuleDetailView, {
    global: { plugins: [router], stubs: { AppNavbar: true } },
  })
  await flushPromises()
  const section = (heading: string) =>
    wrapper.findAll('section').find((node) => node.find('h2').text() === heading)!
  const click = (heading: string, label: string) =>
    section(heading)
      .findAll('button')
      .find((node) => node.text() === label)!
      .trigger('click')

  await click('Modulbeschreibung', 'Bearbeiten')
  await wrapper
    .get('textarea[aria-label="Modulbeschreibung"]')
    .setValue('Überarbeitete Beschreibung')
  await click('Modulbeschreibung', 'Speichern')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'PATCH')).toMatchObject({
    path: '/api/modules/1',
    body: { description: 'Überarbeitete Beschreibung' },
  })

  await click('Lernziele', 'Bearbeiten')
  const learning = () => section('Lernziele').findAll<HTMLInputElement>('input[alt="lernziel"]')
  await learning()[1]!.element.closest('li')!.querySelector<HTMLElement>('.fa-trash-can')!.click()
  await flushPromises()
  expect(learning().map(({ element }) => element.value)).toEqual(['Planen', 'Testen'])
  await wrapper.get('[aria-label="Aktion zurücksetzen"]').trigger('click')
  expect(learning().map(({ element }) => element.value)).toEqual(detail.learningObjectives)
  await click('Lernziele', 'Speichern')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'PUT')).toMatchObject({
    path: '/api/modules/1/learning-objectives',
    body: { learningObjectives: detail.learningObjectives },
  })
  expect(section('Lernziele').text()).toContain('Fehlgeschlagen')
  expect(learning().map(({ element }) => element.value)).toEqual(detail.learningObjectives)
})
