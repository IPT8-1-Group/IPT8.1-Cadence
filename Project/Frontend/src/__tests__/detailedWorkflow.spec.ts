import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import CourseDayPlan from '@/components/planning/CourseDayPlan.vue'
import type { CourseDay } from '@/types/course'
import type { Feinplanung, FeinplanungDayResponse } from '@/types/feinplanung'
import type { OutlinePlanningGroup } from '@/types/grobplanung'
import { json, mockRequests, unexpected } from './testRequests'

enableAutoUnmount(afterEach)
beforeEach(() => setActivePinia(createPinia()))
afterEach(() => vi.unstubAllGlobals())

const day = (id: number): CourseDay => ({
  id,
  courseId: 5,
  date: null,
  startTime: '08:15',
  endTime: '11:45',
  durationMin: 210,
})
const row = (id: number, topic: string, duration = 15): Feinplanung => ({
  id,
  topic,
  dur_min: duration,
  comment: null,
  method: null,
  medium: null,
  desc: null,
  position: id,
  fk_course_day: 10,
  fk_outline_planning: null,
})
function groups(...titles: string[]): OutlinePlanningGroup[] {
  return [
    {
      key: 'day-0',
      dayIndex: 0,
      label: '1. Tag',
      rows: titles.map((title, index) => ({
        key: String(index),
        topic: {
          id: index + 1,
          title,
          desc: null,
          fk_module: 1,
          fk_course: null,
          day_index: 0,
          position: index,
        },
        sessions: new Map(),
        topics: new Map(),
      })),
    },
    { key: 'day-1', dayIndex: 1, label: '2. Tag', rows: [] },
  ]
}

function setup({ days = [day(10)], entries = [row(1, 'Einführung'), row(2, 'Übung')] } = {}) {
  const errors = { write: false, read: false, reorder: false, remove: false }
  function plan(id: number): FeinplanungDayResponse {
    let minutes = 0
    const scheduled = entries
      .filter((entry) => entry.fk_course_day === id)
      .map((entry) => {
        const startMinute = minutes
        minutes += entry.dur_min
        return { ...entry, startMinute, endMinute: minutes, timeRange: `${startMinute}–${minutes}` }
      })
    return {
      day: { ...day(id), availableDurationMin: 210 },
      summary: {
        availableDurationMin: 210,
        totalDurationMin: minutes,
        remainingMin: 210 - minutes,
        isOverCapacity: minutes > 210,
      },
      entries: scheduled,
    }
  }
  const requests = mockRequests((request) => {
    const { method, path, url, body } = request
    if (path === '/api/courses/5/days') {
      if (method === 'GET') return json(days)
      if (method === 'POST') {
        const created = day(days.length + 10)
        days.push(created)
        return json(created, 201)
      }
    }
    if (path === '/api/feinplanung' && method === 'GET') {
      const id = Number(url.searchParams.get('dayId'))
      if (errors.read || !days.some((stored) => stored.id === id))
        return json({ error: 'Lesefehler' }, 500)
      return json(plan(id))
    }
    if (path === '/api/feinplanung' && method === 'POST') {
      if (errors.write) return json({ error: 'Schreibfehler' }, 500)
      const created = { ...row(99, ''), ...(body as Partial<Feinplanung>) }
      entries.push(created)
      return json(created, 201)
    }
    if (path === '/api/feinplanung/reorder' && method === 'POST') {
      if (errors.reorder) return json({ error: 'Sortierung fehlgeschlagen' }, 409)
      const { dayId, orderedIds } = body as { dayId: number; orderedIds: number[] }
      entries = orderedIds.map((id) => entries.find((entry) => entry.id === id)!)
      return json(plan(dayId))
    }
    const entry = entries.find(({ id }) => path.match(new RegExp(`/feinplanung/${id}(?:/move)?$`)))
    if (entry && method === 'PUT') {
      if (errors.write) return json({ error: 'Schreibfehler' }, 500)
      Object.assign(entry, body)
      return json(entry)
    }
    if (entry && path.endsWith('/move') && method === 'POST') {
      entry.fk_course_day = (body as { targetDayId: number }).targetDayId
      return json(entry)
    }
    if (entry && method === 'DELETE') {
      if (errors.remove) return json({ error: 'Löschen fehlgeschlagen' }, 500)
      entries = entries.filter(({ id }) => id !== entry.id)
      return new Response(null, { status: 204 })
    }
    return unexpected(request)
  })
  const render = () =>
    mount(CourseDayPlan, {
      props: {
        courseId: 5,
        objectives: [],
        outlineGroups: groups('Logische Gatter', 'Wahrheitstabellen'),
      },
      slots: {
        header:
          '<template #header="slot"><button id="add-entry" :disabled="slot.locked || !slot.canAddEntry" @click="slot.addEntry">Zeile hinzufügen</button></template>',
      },
      global: { stubs: { teleport: true } },
    })
  return {
    render,
    errors,
    writes: () => requests.filter(({ method }) => method !== 'GET'),
    requests,
  }
}

const button = (wrapper: VueWrapper, text: string) =>
  wrapper.findAll('button').find((candidate) => candidate.text() === text)!
const dialog = (wrapper: VueWrapper) => wrapper.find('[role="dialog"]')
const action = (wrapper: VueWrapper, topic = 'Einführung') =>
  wrapper.find(`select[aria-label="Aktionen für ${topic}"]`)
async function draft(wrapper: VueWrapper, topic: string) {
  await wrapper.get('#add-entry').trigger('click')
  await dialog(wrapper).get('input:not([type])').setValue(topic)
}
async function submit(wrapper: VueWrapper) {
  await dialog(wrapper).trigger('submit')
  await flushPromises()
}

describe('Feinplanung im Tagesplan', () => {
  it('[FEIN-03/04] speichert einen virtuellen Tag vor der Ablaufzeile und lädt den Stand neu', async () => {
    const api = setup({ days: [], entries: [] })
    const wrapper = api.render()
    await flushPromises()
    await draft(wrapper, '  Einstieg  ')
    await submit(wrapper)

    expect(api.writes().map(({ method, path, body }) => ({ method, path, body }))).toEqual([
      {
        method: 'POST',
        path: '/api/courses/5/days',
        body: { date: null, startTime: '08:15', endTime: '11:45' },
      },
      {
        method: 'POST',
        path: '/api/feinplanung',
        body: {
          fk_course_day: 10,
          topic: 'Einstieg',
          dur_min: 15,
          comment: null,
          desc: null,
          medium: null,
          method: null,
        },
      },
    ])
    expect(action(wrapper, 'Einstieg').exists()).toBe(true)
    wrapper.unmount()
    const reloaded = api.render()
    await flushPromises()
    expect(action(reloaded, 'Einstieg').exists()).toBe(true)
  })

  it.each(['0', '-1', '1.5', '2147483648'])('[FEIN-05] lehnt Inline-Dauer %s ab', async (value) => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    const input = wrapper.get<HTMLInputElement>(
      'input[aria-label="Dauer für Einführung in Minuten"]',
    )
    await input.setValue(value)
    expect(input.element.value).toBe('15')
    expect(api.writes()).toEqual([])
    expect(wrapper.get('[role="alert"]').text()).toContain('positive ganze Zahl')
  })

  it('[FEIN-05] sendet kein Formular mit einem Thema aus Leerzeichen', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    await draft(wrapper, '   ')
    await submit(wrapper)
    expect(dialog(wrapper).exists()).toBe(true)
    expect(api.writes()).toEqual([])
  })

  it('[FEIN-06] verwirft Entwurf beim Abbrechen und sendet kein Tagesfeld beim Bearbeiten', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    await action(wrapper).setValue('edit')
    await dialog(wrapper).get('input:not([type])').setValue('Entwurf')
    await button(wrapper, 'Abbrechen').trigger('click')
    expect(api.writes()).toEqual([])
    await action(wrapper).setValue('edit')
    const topic = dialog(wrapper).get<HTMLInputElement>('input:not([type])')
    expect(topic.element.value).toBe('Einführung')
    await topic.setValue('Überblick')
    await submit(wrapper)
    expect(api.writes()).toHaveLength(1)
    expect(api.writes()[0]).toMatchObject({
      method: 'PUT',
      path: '/api/feinplanung/1',
      body: { topic: 'Überblick' },
    })
    expect(api.writes()[0]?.body).not.toHaveProperty('fk_course_day')
    expect(action(wrapper, 'Überblick').exists()).toBe(true)
  })

  it('[FEIN-06] speichert optionalen Inlinewert als null und stellt nach einem Fehler den alten Wert wieder her', async () => {
    const api = setup({ entries: [{ ...row(1, 'Einführung'), comment: 'Alt' }] })
    const wrapper = api.render()
    await flushPromises()
    const comment = wrapper.get<HTMLInputElement>('input[aria-label="Kommentar für Einführung"]')
    api.errors.write = true
    await comment.setValue('Entwurf')
    await flushPromises()
    expect(comment.element.value).toBe('Alt')
    expect(wrapper.get('[role="alert"]').text()).toContain('Schreibfehler')
    api.errors.write = false
    await comment.setValue('  ')
    await flushPromises()
    expect(api.writes()[1]).toMatchObject({
      method: 'PUT',
      path: '/api/feinplanung/1',
      body: { comment: null },
    })
  })

  it('[FEIN-07] sortiert per Tastatur und behält nach einem Konflikt die gespeicherte Reihenfolge', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    const handle = wrapper.get('button[aria-label="Übung: Reihenfolge ändern"]')
    await handle.trigger('keydown.up')
    await flushPromises()
    expect(api.writes()[0]).toMatchObject({
      method: 'POST',
      path: '/api/feinplanung/reorder',
      body: { dayId: 10, orderedIds: [2, 1] },
    })
    expect(wrapper.findAll('.drag-handle').map((item) => item.attributes('aria-label'))).toEqual([
      'Übung: Reihenfolge ändern',
      'Einführung: Reihenfolge ändern',
    ])
    api.errors.reorder = true
    await handle.trigger('keydown.down')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('Sortierung fehlgeschlagen')
    expect(wrapper.find('.drag-handle').attributes('aria-label')).toContain('Übung')
  })

  it('[FEIN-08] verschiebt eine Zeile auf einen zuvor virtuellen Zieltag', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    await action(wrapper).setValue('-2')
    await flushPromises()
    expect(api.writes().map(({ path }) => path)).toEqual([
      '/api/courses/5/days',
      '/api/feinplanung/1/move',
    ])
    expect(api.writes()[1]?.body).toEqual({ targetDayId: 11 })
    expect(action(wrapper).exists()).toBe(true)
    await button(wrapper, '1. Tag').trigger('click')
    await flushPromises()
    expect(wrapper.find('select[aria-label="Aktionen für Einführung"]').exists()).toBe(false)
    expect(action(wrapper, 'Übung').exists()).toBe(true)
  })

  it('[FEIN-09] löscht erst nach Bestätigung und behält die Zeile bei einem Serverfehler', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    await action(wrapper).setValue('delete')
    await button(wrapper, 'Abbrechen').trigger('click')
    expect(api.writes()).toEqual([])
    api.errors.remove = true
    await action(wrapper).setValue('delete')
    await submit(wrapper)
    expect(wrapper.get('[role="alert"]').text()).toContain('Löschen fehlgeschlagen')
    expect(action(wrapper).exists()).toBe(true)
    api.errors.remove = false
    await action(wrapper).setValue('delete')
    await submit(wrapper)
    expect(api.writes()).toHaveLength(2)
    expect(api.writes()[1]).toMatchObject({ method: 'DELETE', path: '/api/feinplanung/1' })
    expect(wrapper.find('select[aria-label="Aktionen für Einführung"]').exists()).toBe(false)
  })

  it('[FEIN-12] erhält den Entwurf bei Schreibfehler und wiederholt nach Lesefehler nur GET', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    await draft(wrapper, 'Entwurf')
    api.errors.write = true
    await submit(wrapper)
    expect(dialog(wrapper).get<HTMLInputElement>('input:not([type])').element.value).toBe('Entwurf')
    expect(dialog(wrapper).text()).toContain('Schreibfehler')
    api.errors.write = false
    api.errors.read = true
    await submit(wrapper)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Lesefehler')
    api.errors.read = false
    const before = api.requests.length
    await button(wrapper, 'Erneut laden').trigger('click')
    await flushPromises()
    expect(api.requests.slice(before).map(({ method }) => method)).toEqual(['GET', 'GET'])
    expect(api.writes()).toHaveLength(2)
    expect(action(wrapper, 'Entwurf').exists()).toBe(true)
  })

  it.each([210, 211])('[FEIN-11] stellt Kapazität bei %s Minuten dar', async (minutes) => {
    const api = setup({ entries: [row(1, 'Einführung', minutes)] })
    const wrapper = api.render()
    await flushPromises()
    expect(wrapper.text()).toContain('210 Min')
    expect(wrapper.text().includes('überplant')).toBe(minutes > 210)
  })

  it('[FEIN-01/02/13] übernimmt neue Lektionstitel und hält bestehende Zeilen bei Grobplanungsfehler sichtbar', async () => {
    const api = setup()
    const wrapper = api.render()
    await flushPromises()
    expect(wrapper.text()).toContain('L1 - Logische Gatter')
    await wrapper.setProps({ outlineGroups: groups('Ein neues Thema') })
    expect(wrapper.text()).toContain('L1 - Ein neues Thema')
    expect(wrapper.text()).not.toContain('L1 - Logische Gatter')
    await wrapper.setProps({ outlineError: 'Grobplanung der Klasse konnte nicht geladen werden.' })
    expect(wrapper.text()).not.toContain('L1 - Ein neues Thema')
    expect(action(wrapper).exists()).toBe(true)
    await button(wrapper, 'Grobplanung erneut laden').trigger('click')
    expect(wrapper.emitted('reloadOutlines')).toHaveLength(1)
  })
})
