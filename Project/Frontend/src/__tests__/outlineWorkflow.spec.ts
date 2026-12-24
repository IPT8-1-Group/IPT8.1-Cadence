import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import OutlinePlanningView from '@/pages/Courses/OutlinePlanningView.vue'
import { useAuthStore } from '@/stores/authStore'
import { notification } from '@/utils/notification'
import type { Course, CourseDay } from '@/types/course'
import type { Grobplanung } from '@/types/grobplanung'
import { json, mockRequests, unexpected } from './testRequests'

enableAutoUnmount(afterEach)
beforeEach(() => {
  setActivePinia(createPinia())
  notification.value = null
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())

const buildCourse = (id: number, fk_module_id: number, title: string): Course => ({
  id,
  fk_module_id,
  title,
  desc: null,
})

async function setup(
  initialCourses = [buildCourse(20, 2, 'Fremde Klasse')],
  initialDays = new Map<number, CourseDay[]>(),
) {
  const courses = [...initialCourses]
  const topics: Grobplanung[] = []
  const days = new Map(initialDays)
  const errors = { date: '', course: 0 }
  const requests = mockRequests((request) => {
    const { method, path, url, body } = request
    if (method === 'GET' && /^\/api\/modules\/\d+$/.test(path)) {
      const id = Number(path.split('/')[3])
      return json({
        data: {
          id,
          code: 'M306',
          title: `Modul ${id}`,
          description: null,
          externalUrl: null,
          learningObjectives: [],
          assessments: ['Präsentation'],
          statistics: { courseCount: 0, dayCount: 0, detailedEntryCount: 0 },
        },
      })
    }
    if (path === '/api/courses' && method === 'GET') return json(courses)
    if (path === '/api/courses' && method === 'POST') {
      const { title, fk_module_id } = body as Course
      const created = buildCourse(30, fk_module_id, title)
      courses.push(created)
      return json(created, 201)
    }
    const match = /^\/api\/courses\/(\d+)\/days(?:\/(\d+))?$/.exec(path)
    if (match) {
      const id = Number(match[1])
      const stored = days.get(id) ?? []
      if (method === 'GET')
        return id === errors.course ? json({ error: 'Termine nicht verfügbar' }, 500) : json(stored)
      if (method === 'POST') {
        const fields = body as Pick<CourseDay, 'date' | 'startTime' | 'endTime'>
        if (fields.date === errors.date) return json({ error: 'Termin fehlgeschlagen' }, 500)
        const created = { ...fields, id: 100 + stored.length, courseId: id, durationMin: 210 }
        days.set(id, [...stored, created])
        return json(created, 201)
      }
      if (method === 'PUT') {
        const edited = stored.find(({ id }) => id === Number(match[2]))
        if (!edited) return unexpected(request)
        Object.assign(edited, body)
        return json(edited)
      }
    }
    if (method === 'GET' && path.endsWith('/placements')) return json([])
    if (method === 'GET' && path === '/api/grobplanung') {
      return json(url.searchParams.has('moduleId') ? topics : [])
    }
    if (method === 'POST' && path === '/api/grobplanung') {
      const created = {
        id: 71,
        fk_course: null,
        day_index: null,
        position: 0,
        ...(body as Pick<Grobplanung, 'title' | 'desc' | 'fk_module'>),
      }
      topics.push(created)
      return json(created, 201)
    }
    if (method === 'PUT' && path === '/api/grobplanung/71') {
      Object.assign(topics[0]!, body)
      return json(topics[0])
    }
    if (method === 'PUT' && path === '/api/grobplanung/module/1/layout') {
      const positions = (
        body as { positions: { outlineId: number; position: number; dayIndex: number | null }[] }
      ).positions
      for (const { outlineId, position, dayIndex } of positions) {
        Object.assign(
          topics.find(({ id }) => outlineId === id)!,
          { day_index: dayIndex, position },
        )
      }
      return new Response(null, { status: 204 })
    }
    return unexpected(request)
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/outlinePlanning/:id', component: OutlinePlanningView }],
  })
  await router.push('/outlinePlanning/1')
  const render = () =>
    mount(OutlinePlanningView, {
      global: {
        plugins: [router],
        stubs: { AppNavbar: true, PushInNotification: true, teleport: true },
      },
    })
  const wrapper = render()
  await flushPromises()
  return { wrapper, render, router, requests, errors, days }
}
const button = (wrapper: VueWrapper, text: string) =>
  wrapper.findAll('button').find((candidate) => candidate.text() === text)!
const dialog = (wrapper: VueWrapper) => wrapper.get('[role="dialog"]')

it('[GROB-01/04/06] filtert nach Modul und setzt Klassenanlage nach Terminfehler fort', async () => {
  const { wrapper, requests, days, errors } = await setup()
  expect(wrapper.text()).not.toContain('Fremde Klasse')
  const addWeekday = () => wrapper.get('button[aria-label="Wochentag hinzufügen"]')
  for (const weekday of ['Mittwoch', 'Freitag']) {
    await addWeekday().trigger('click')
    await wrapper.get('select[aria-label="Wochentag auswählen"]').setValue(weekday)
  }
  await wrapper.get('button[aria-label="Klasse zum Modul hinzufügen"]').trigger('click')
  await dialog(wrapper).get('#new-course-title').setValue('  Klasse A  ')
  await dialog(wrapper).get('input[type="date"]').setValue('2026-12-07')
  errors.date = '2026-12-09'
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  expect(dialog(wrapper).text()).toContain('Die Klasse wurde bereits angelegt')
  expect(dialog(wrapper).text()).toContain('Termin fehlgeschlagen')
  errors.date = ''
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  const creates = requests.filter(
    ({ path, method }) => path === '/api/courses' && method === 'POST',
  )
  expect(creates).toHaveLength(1)
  expect(creates[0]?.body).toMatchObject({ title: 'Klasse A', fk_module_id: 1 })
  const dates = days.get(30)!
  expect(dates.length).toBeGreaterThanOrEqual(2)
  expect(dates.slice(0, 2).map(({ date, durationMin }) => ({ date, durationMin }))).toEqual([
    { date: '2026-12-07', durationMin: 210 },
    { date: '2026-12-09', durationMin: 210 },
  ])
  expect(wrapper.text()).toContain('Klasse A')
})

it('[GROB-02] speichert sortierte Wochentage je Benutzer und Modul und lädt sie erneut', async () => {
  const { wrapper, render, router } = await setup()
  for (const weekday of ['Freitag', 'Dienstag']) {
    await wrapper.get('button[aria-label="Wochentag hinzufügen"]').trigger('click')
    await wrapper.get('select[aria-label="Wochentag auswählen"]').setValue(weekday)
  }
  await wrapper.get('button[aria-label="Weniger Kurstage pro Woche"]').trigger('click')
  expect(JSON.parse(localStorage.getItem('cadence.outline-settings.local.1')!)).toEqual({
    daysPerWeek: 3,
    weekdays: ['Montag', 'Dienstag', 'Freitag'],
  })
  wrapper.unmount()
  const reopened = render()
  await flushPromises()
  expect(reopened.find('button[aria-label="Freitag entfernen"]').exists()).toBe(true)
  await router.push('/outlinePlanning/2')
  await flushPromises()
  expect(reopened.find('button[aria-label="Freitag entfernen"]').exists()).toBe(false)
  useAuthStore().user = { id: 100 } as NonNullable<ReturnType<typeof useAuthStore>['user']>
  await router.push('/outlinePlanning/1')
  await flushPromises()
  expect(reopened.find('button[aria-label="Freitag entfernen"]').exists()).toBe(false)
})

it('[GROB-08/09/10] erstellt Thema ohne Klasse, bearbeitet und verschiebt es und lädt die Position vom Server', async () => {
  const { wrapper, render, requests } = await setup([])
  await button(wrapper, 'Kurs hinzufügen').trigger('click')
  await dialog(wrapper).get('input').setValue('  Logische Gatter  ')
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  expect(requests.find(({ method }) => method === 'POST')).toMatchObject({
    path: '/api/grobplanung',
    body: { fk_module: 1, title: 'Logische Gatter', desc: null },
  })
  await wrapper.get('button[aria-label="Thema bearbeiten: Logische Gatter"]').trigger('click')
  await dialog(wrapper).get('input').setValue('Wahrheitstabellen')
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  expect(requests.find(({ path }) => path === '/api/grobplanung/71')).toMatchObject({
    method: 'PUT',
    body: { title: 'Wahrheitstabellen', desc: null },
  })
  const move = wrapper.get<HTMLSelectElement>(
    'select[aria-label="Inhalt verschieben: Wahrheitstabellen"]',
  )
  const target = [...move.element.options].find((option) => option.text.includes('Tag'))!
  await move.setValue(target.value)
  await flushPromises()
  expect(requests.find(({ path }) => path.endsWith('/layout'))).toMatchObject({
    method: 'PUT',
    body: { positions: [{ outlineId: 71, dayIndex: 0, position: 0 }] },
  })
  wrapper.unmount()
  const reloaded = render()
  await flushPromises()
  expect(reloaded.findAll('button[aria-label="Thema bearbeiten: Wahrheitstabellen"]')).toHaveLength(
    1,
  )
  expect(reloaded.get('[aria-label="Inhalte 1. Tag"]').text()).toContain('Wahrheitstabellen')
})

it('[GROB-12] schreibt bei reiner Zeitänderung nur den Termin der ausgewählten Klasse', async () => {
  const date = '2026-12-07'
  const { wrapper, requests } = await setup(
    [buildCourse(20, 1, 'Klasse A'), buildCourse(21, 1, 'Klasse B')],
    new Map([
      [
        21,
        [{ id: 70, courseId: 21, date, startTime: '08:15', endTime: '11:45', durationMin: 210 }],
      ],
    ]),
  )
  await wrapper
    .get('button[aria-label^="Klasse B,"][aria-label$="Termin bearbeiten"]')
    .trigger('click')
  await dialog(wrapper).findAll('input[type="time"]')[1]!.setValue('12:15')
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  const writes = requests.filter(({ method }) => method !== 'GET')
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({
    method: 'PUT',
    path: '/api/courses/21/days/70',
    body: { startTime: '08:15', endTime: '12:15' },
  })
  expect(writes[0]?.body).not.toHaveProperty('date')
})

it('[GROB-13] zeigt den Ladefehler und lädt die Klassenplanung beim Wiederholen', async () => {
  const { wrapper, errors, router } = await setup([buildCourse(30, 1, 'Klasse A')])
  errors.course = 30
  await router.push('/outlinePlanning/2')
  await flushPromises()
  await router.push('/outlinePlanning/1')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('Termine nicht verfügbar')
  errors.course = 0
  await button(wrapper, 'Erneut laden').trigger('click')
  await flushPromises()
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(wrapper.text()).toContain('Klasse A')
})

it('[GROB-PROD-09] bietet nach Auswahl eines zweiten Wochentags das persistente Ziel 1 an', async () => {
  const { wrapper, requests, render } = await setup([buildCourse(30, 1, 'Testklasse')])
  await wrapper.get('button[aria-label="Wochentag hinzufügen"]').trigger('click')
  await wrapper.get('select[aria-label="Wochentag auswählen"]').setValue('Dienstag')
  await flushPromises()
  await button(wrapper, 'Kurs hinzufügen').trigger('click')
  await dialog(wrapper).get('input').setValue('Verschiebetest')
  await dialog(wrapper).trigger('submit')
  await flushPromises()
  const move = wrapper.get<HTMLSelectElement>('select[aria-label="Inhalt verschieben: Verschiebetest"]')
  expect([...move.element.options].map(option => option.value)).toContain('1')
  await move.setValue('1')
  await flushPromises()
  expect(requests.find(({ path }) => path.endsWith('/layout'))).toMatchObject({
    method: 'PUT',
    body: { positions: [{ outlineId: 71, dayIndex: 1, position: 0 }] },
  })
  wrapper.unmount()
  const reloaded = render()
  await flushPromises()
  expect(reloaded.get('[aria-label="Inhalte 2. Tag"]').text()).toContain('Verschiebetest')
})
