import { afterEach, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import OutlinePlanningView from '@/pages/Courses/OutlinePlanningView.vue'
import UpdateModule from '@/components/modules/UpdateModule.vue'

let wrapper: ReturnType<typeof mount>
afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('zeigt und bearbeitet modulweite Kontrollen in der Grobplanung ohne Klassen', async () => {
  setActivePinia(createPinia())
  const module = {
    id: 1,
    code: 'M306',
    title: 'Projekt',
    description: '',
    externalUrl: null,
    learningObjectives: [],
    assessments: ['Prüfung A', 'Prüfung B'],
    statistics: { courseCount: 0, dayCount: 0, detailedEntryCount: 0 },
  }
  const fetchMock = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/modules/1')) {
      if (options?.method === 'PATCH') Object.assign(module, JSON.parse(options.body as string))
      return new Response(JSON.stringify({ data: module }), { status: 200 })
      return new Response(JSON.stringify({ data: module }), { status: 200 })
    }
    if (url.endsWith('/courses')) return new Response('[]', { status: 200 })
    throw new Error('Unerwartete API-Anfrage: ' + url)
    if (url.endsWith('/courses')) return new Response('[]', { status: 200 })
    throw new Error('Unerwartete API-Anfrage: ' + url)
  })
  vi.stubGlobal('fetch', fetchMock)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/outlinePlanning/:id', component: OutlinePlanningView }],
  })
  await router.push('/outlinePlanning/1')
  await router.isReady()
  wrapper = mount(OutlinePlanningView, {
    global: {
      plugins: [router],
      stubs: {
        AppNavbar: true,
        OutlineCoursePlan: true,
        CreateCourse: true,
        PushInNotification: true,
        UpdateModule: {
          name: 'UpdateModule',
          props: ['assessments', 'saving'],
          template: '<div />',
        },
      },
    },
  })
  await flushPromises()
  expect(wrapper.text()).toContain('Prüfung A')
  expect(wrapper.text()).toContain('Prüfung B')
  const edit = wrapper.get('[data-testid="edit-module-assessments"]')

  expect(edit.attributes('disabled')).toBeUndefined()
  await edit.trigger('click')
  expect(edit.attributes('disabled')).toBeUndefined()
  await edit.trigger('click')
  const popup = wrapper.findComponent(UpdateModule)
  expect(popup.props('assessments')).toEqual(['Prüfung A', 'Prüfung B'])
  popup.vm.$emit('update', {
    code: 'M306',
    title: 'Projekt',
    description: '',
    externalUrl: null,
    assessments: ['Neu'],
  })
  await flushPromises()
  expect(wrapper.text()).toContain('Neu')
  expect(wrapper.text()).not.toContain('Prüfung A')
  expect(wrapper.findComponent(UpdateModule).exists()).toBe(false)
  expect(fetchMock.mock.calls.filter(([, o]) => o?.method === 'PATCH')).toHaveLength(1)
  expect(fetchMock.mock.calls.filter(([, o]) => o?.method === 'PATCH')).toHaveLength(1)
})
