import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useModuleStore } from '@/stores/moduleStore.ts'
import ModulesView from '@/pages/Modules/ModulesView.vue'

const sampleList = {
  data: [
    { id: 1, code: 'M306', title: 'Projektarbeit', description: null, courseCount: 2, createdAt: null, updatedAt: null },
    {
      id: 2,
      code: 'M319',
      title: 'Applikationen <img src=x onerror="window.__xss=1">',
      description: 'Grundlagen',
      courseCount: 0,
      createdAt: null,
      updatedAt: null,
    },
  ],
  pagination: { page: 1, pageSize: 20, total: 2 },
}

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Module Store & Suche', () => {
  it('[MOD-01/03/06/08] laedt, erstellt, aktualisiert und loescht Module', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(sampleList), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: sampleList.data[0] }), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { ...sampleList.data[0], title: 'Neu' } }), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
    vi.stubGlobal('fetch', fetchMock)

    const store = useModuleStore()
    await store.getModules()
    expect(store.modulesData?.data).toHaveLength(2)

    const created = await store.createModule({ code: 'M306', title: 'Projektarbeit', description: null })
    expect(created?.id).toBe(1)

    const patched = await store.patchModule(1, { title: 'Neu' })
    expect(patched?.title).toBe('Neu')

    expect(await store.deleteModule(2)).toBe(true)
  })

  it('[MOD-02/UI-04] filtert ueber mehrere Felder inkl. null-Beschreibung und fuehrt kein XSS aus', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(sampleList), { status: 200 })))

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/modules', component: ModulesView },
        { path: '/moduleDetail/:id', component: { template: '<div />' } },
      ],
    })
    await router.push('/modules')
    await router.isReady()

    const wrapper = mount(ModulesView, {
      global: {
        plugins: [router],
        stubs: { AppNavbar: true, ModuleEditMenu: true, ModuleOptionsMenu: true, CreateModule: true },
      },
    })
    await flushPromises()

    expect(wrapper.find('img[src="x"]').exists()).toBe(false)
    expect((window as unknown as Record<string, unknown>).__xss).toBeUndefined()

    const search = wrapper.find('input[type="text"]')
    await search.setValue('m306 projekt')
    expect(wrapper.text()).toContain('M306')
    expect(wrapper.text()).not.toContain('M319')

    await search.setValue('gibtsnicht')
    expect(wrapper.text()).toContain('Keine Einträge gefunden.')
  })
})
