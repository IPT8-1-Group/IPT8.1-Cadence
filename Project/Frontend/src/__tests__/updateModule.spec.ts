import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import UpdateModule from '@/components/modules/UpdateModule.vue'
import { useModuleStore } from '@/stores/moduleStore.ts'

let wrapper: ReturnType<typeof mount>
const original = ['Schriftliche Prüfung', 'Projektpräsentation']
function open(assessments = [...original]) {
  wrapper = mount(UpdateModule, {
    props: {
      code: 'M306',
      title: 'Projekt',
      description: null,
      externalUrl: 'https://example.com/alt',
      learningObjectives: [],
      assessments,
    },
    global: { stubs: { PopUpLayout: { name: 'PopUpLayout', template: '<div><slot /></div>' } } },
  })
  return wrapper
}
async function submit() {
  wrapper.findComponent({ name: 'PopUpLayout' }).vm.$emit('submit')
  await flushPromises()
}
beforeEach(() => {
  setActivePinia(createPinia())
  vi.stubGlobal('fetch', vi.fn())
})
afterEach(() => {
  wrapper?.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Modulweite Kurskontrollen', () => {
  it('lädt vorhandene Werte ohne Kursabfrage und ergänzt beliebige Einträge', async () => {
    const w = open()
    expect(fetch).not.toHaveBeenCalled()
    await w.find('input[aria-label="Kurskontrolle 1"]').setValue('  Neue Prüfung  ')
    await w
      .findAll('button')
      .find((b) => b.text().includes('hinzufügen'))!
      .trigger('click')
    await w.find('input[aria-label="Kurskontrolle 3"]').setValue('Weitere Prüfung')
    await w.find('input[type="url"]').setValue('https://example.com/neu')
    await submit()
    expect(w.emitted('update')?.[0]?.[0]).toEqual({
      code: 'M306',
      title: 'Projekt',
      description: '',
      externalUrl: 'https://example.com/neu',
      assessments: ['Neue Prüfung', 'Projektpräsentation', 'Weitere Prüfung'],
    })
    expect(original).toEqual(['Schriftliche Prüfung', 'Projektpräsentation'])
  })
  it('kann alle Kontrollen und die URL entfernen', async () => {
    const w = open()
    await w.find('input[type="url"]').setValue('')
    await w.find('button[aria-label*="entfernen"]').trigger('click')
    await w.find('button[aria-label*="entfernen"]').trigger('click')
    await submit()
    expect(w.emitted('update')?.[0]?.[0]).toMatchObject({ externalUrl: null, assessments: [] })
  })
  it('funktioniert ohne Klassen und ignoriert leere Eingabezeilen', async () => {
    const w = open([])
    await w
      .findAll('button')
      .find((b) => b.text().includes('hinzufügen'))!
      .trigger('click')
    await w.find('input[aria-label="Kurskontrolle 2"]').setValue('  ')
    await submit()
    expect(w.emitted('update')?.[0]?.[0]).toMatchObject({ assessments: [] })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('verwirft Entwürfe beim Abbrechen und sperrt Felder während des Speicherns', async () => {
    const w = open(original)
    await w.find('input[aria-label="Kurskontrolle 1"]').setValue('Entwurf')
    w.findComponent({ name: 'PopUpLayout' }).vm.$emit('close')
    expect(w.emitted('update')).toBeUndefined()
    expect(original[0]).toBe('Schriftliche Prüfung')
    await w.setProps({ saving: true })
    await submit()
    expect(w.emitted('update')).toBeUndefined()
    expect(w.find('input[aria-label="Kurskontrolle 1"]').attributes('disabled')).toBeDefined()
  })
  it('validiert URL und Länge der Kurskontrollen', async () => {
    const w = open()
    await w.find('input[type="url"]').setValue('javascript:alert(1)')
    await submit()
    expect(w.emitted('update')).toBeUndefined()
    expect(w.text()).toContain('gültige Modul-URL')
    await w.find('input[type="url"]').setValue('https://example.com')
    await w.find('input[aria-label="Kurskontrolle 1"]').setValue('a'.repeat(101))
    await submit()
    expect(w.emitted('update')).toBeUndefined()
    expect(w.text()).toContain('maximal 100 Zeichen')
  })
  it('speichert URL und Liste gemeinsam über PATCH /modules/:id', async () => {
    const data = {
      id: 1,
      code: 'M306',
      title: 'Projekt',
      externalUrl: 'https://example.com',
      assessments: ['Prüfung'],
    }
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ data }), { status: 200 }))
    const store = useModuleStore()
    expect(
      await store.patchModule(1, { externalUrl: data.externalUrl, assessments: data.assessments }),
    ).toEqual(data)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, options] = vi.mocked(fetch).mock.calls[0]!
    expect(new URL(String(url), 'http://localhost').pathname).toBe('/api/modules/1')
    expect(options?.method).toBe('PATCH')
    expect(JSON.parse(options?.body as string)).toEqual({
      externalUrl: data.externalUrl,
      assessments: ['Prüfung'],
    })
  })
})

describe('[MOD-05] Grenzen der Modulfelder', () => {
  it.each([
    ['code', ' '.repeat(3)],
    ['code', 'M'.repeat(21)],
    ['title', ' '.repeat(3)],
    ['title', 'T'.repeat(101)],
    ['description', 'x'.repeat(256)],
  ])('sendet kein Update für ungültiges Feld %s (%s)', async (field, value) => {
    const w = open()
    const fields = {
      code: w.findAll('input[type="text"]')[0]!,
      title: w.findAll('input[type="text"]')[1]!,
      description: w.get('textarea'),
    }
    await fields[field as keyof typeof fields].setValue(value)
    await submit()
    expect(w.emitted('update')).toBeUndefined()
  })
})
