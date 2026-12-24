import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'
import { call, raw, type Course, type Day, type Entry, type Module, type Outline, type Session } from './api'

export function ownsText(value: unknown, marker: string): boolean {
  return typeof value === 'string' && value.startsWith(marker)
}

/** Per-test ledger: only IDs created/registered during this test can be cleaned up.
 * Cleanup is explicit; no global searches followed by bulk deletion.
 */
export class Resources {
  readonly marker = `CD-TEST-${randomBytes(6).toString('hex')}`
  readonly code = `CT${randomBytes(7).toString('hex')}`
  readonly modules = new Map<number, string>()
  readonly courses = new Map<number, { moduleId: number; title: string }>()
  readonly days = new Map<number, number>()
  readonly outlines = new Map<number, number>()
  readonly entries = new Map<number, number>()
  private manifest?: string

  constructor(readonly request: APIRequestContext, readonly session: Session, manifest?: string) {
    this.manifest = manifest
    this.save()
  }

  save() {
    if (!this.manifest) return
    fs.mkdirSync(path.dirname(this.manifest), { recursive: true })
    fs.writeFileSync(this.manifest, JSON.stringify({
      marker: this.marker, code: this.code,
      modules: [...this.modules], courses: [...this.courses], days: [...this.days],
      outlines: [...this.outlines], entries: [...this.entries],
    }, null, 2))
  }

  registerModule(module: Module) {
    if (!Number.isSafeInteger(module.id) || module.id < 1 || module.code !== this.code || !ownsText(module.title, this.marker)) {
      throw new Error('Testmodul stimmt nicht mit dem laufenden Test ueberein.')
    }
    this.modules.set(module.id, module.code)
    this.save()
    return module
  }

  registerCourse(course: Course) {
    if (!Number.isSafeInteger(course.id) || course.id < 1 || !this.modules.has(course.fk_module_id) || !ownsText(course.title, this.marker)) {
      throw new Error('Klasse gehoert nicht zum Testmodul.')
    }
    this.courses.set(course.id, { moduleId: course.fk_module_id, title: course.title })
    this.save()
    return course
  }

  registerDay(day: Day) {
    if (!Number.isSafeInteger(day.id) || day.id < 1 || !this.courses.has(day.courseId)) throw new Error('Kurstag gehoert nicht zur Testklasse.')
    this.days.set(day.id, day.courseId)
    this.save()
    return day
  }

  registerOutline(outline: Outline) {
    if (!Number.isSafeInteger(outline.id) || outline.id < 1 || !this.modules.has(outline.fk_module) || !ownsText(outline.title, this.marker)) {
      throw new Error('Thema gehoert nicht zum Testmodul.')
    }
    this.outlines.set(outline.id, outline.fk_module)
    this.save()
    return outline
  }

  registerEntry(entry: Entry) {
    if (!Number.isSafeInteger(entry.id) || entry.id < 1 || !this.days.has(entry.fk_course_day) || !ownsText(entry.topic, this.marker)) {
      throw new Error('Feinplanungszeile gehoert nicht zum Testkurstag.')
    }
    this.entries.set(entry.id, entry.fk_course_day)
    this.save()
    return entry
  }

  async module() {
    const result = await call<{ data: Module }>(this.request, 'POST', '/modules', this.session, {
      code: this.code, title: `${this.marker} Modul`, description: this.marker,
    }, 201)
    return this.registerModule(result.data)
  }

  async course(moduleId: number) {
    if (!this.modules.has(moduleId)) throw new Error('Unbekanntes Testmodul.')
    return this.registerCourse(await call<Course>(this.request, 'POST', '/courses', this.session, {
      title: `${this.marker} Klasse`, desc: this.marker, fk_module_id: moduleId,
    }, 201))
  }

  async day(courseId: number, date: string | null = null) {
    if (!this.courses.has(courseId)) throw new Error('Unbekannte Testklasse.')
    return this.registerDay(await call<Day>(this.request, 'POST', `/courses/${courseId}/days`, this.session, {
      date, startTime: '08:15:00', endTime: '11:45:00',
    }, 201))
  }

  private async read<T>(endpoint: string): Promise<T | undefined> {
    const response = await raw(this.request, 'GET', endpoint, this.session)
    if (response.status() === 404) return undefined
    if (response.status() !== 200) throw new Error(`Cleanup-Pruefung ${endpoint}: HTTP ${response.status()}.`)
    return response.json() as Promise<T>
  }

  async preflight() {
    // Refuse deletion if anybody added untracked descendants or changed identity.
    for (const [id, code] of this.modules) {
      const found = await this.read<{ data: Module }>(`/modules/${id}`)
      if (!found) continue
      if (found.data.code !== code || !ownsText(found.data.title, this.marker)) throw new Error('Cleanup gestoppt: Identitaet des Testmoduls veraendert.')
      const courses = await call<Course[]>(this.request, 'GET', '/courses', this.session)
      if (courses.some((course) => course.fk_module_id === id && !this.courses.has(course.id))) {
        throw new Error('Cleanup gestoppt: Testmodul hat eine nicht registrierte Klasse.')
      }
      const topics = await call<Outline[]>(this.request, 'GET', `/grobplanung?moduleId=${id}`, this.session)
      if (topics.some((topic) => !this.outlines.has(topic.id))) throw new Error('Cleanup gestoppt: Testmodul hat nicht registrierte Themen.')
    }
    for (const [id, owned] of this.courses) {
      const course = await this.read<Course>(`/courses/${id}`)
      if (!course) continue
      if (course.fk_module_id !== owned.moduleId || course.title !== owned.title) throw new Error('Cleanup gestoppt: Klassenidentitaet veraendert.')
      const days = await call<Day[]>(this.request, 'GET', `/courses/${id}/days`, this.session)
      if (days.some((day) => !this.days.has(day.id))) throw new Error('Cleanup gestoppt: Klasse hat nicht registrierte Kurstage.')
    }
    for (const [id, courseId] of this.days) {
      const day = await this.read<Day>(`/courses/days/${id}`)
      if (!day) continue
      if (day.courseId !== courseId) throw new Error('Cleanup gestoppt: Kurstag gehoert zu einer anderen Klasse.')
      const plan = await call<{ entries: Entry[] }>(this.request, 'GET', `/feinplanung?dayId=${id}`, this.session)
      if (plan.entries.some((entry) => !this.entries.has(entry.id))) throw new Error('Cleanup gestoppt: Kurstag hat nicht registrierte Feinplanungszeilen.')
    }
    for (const [id, dayId] of this.entries) {
      const entry = await this.read<Entry>(`/feinplanung/${id}`)
      if (entry && (entry.fk_course_day !== dayId || !ownsText(entry.topic, this.marker))) throw new Error('Cleanup gestoppt: Feinplanungszeile veraendert.')
    }
    for (const [id, moduleId] of this.outlines) {
      const topic = await this.read<Outline>(`/grobplanung/${id}`)
      if (topic && (topic.fk_module !== moduleId || !ownsText(topic.title, this.marker))) throw new Error('Cleanup gestoppt: Themenidentitaet veraendert.')
    }
  }

  async cleanup() {
    await this.preflight()
    const endpoints = [
      ...[...this.entries.keys()].map((id) => `/feinplanung/${id}`),
      ...[...this.outlines.keys()].map((id) => `/grobplanung/${id}`),
      ...[...this.days.keys()].map((id) => `/courses/days/${id}`),
      ...[...this.courses.keys()].map((id) => `/courses/${id}`),
      ...[...this.modules.keys()].map((id) => `/modules/${id}`),
    ]
    // Stop on errors instead of letting a parent DELETE cascade over an unresolved child.
    for (const endpoint of endpoints) {
      const exists = await this.read(endpoint)
      if (!exists) continue
      const response = await raw(this.request, 'DELETE', endpoint, this.session)
      if (![204, 404].includes(response.status())) throw new Error(`Cleanup ${endpoint}: HTTP ${response.status()}. Manifest fuer manuelle Pruefung behalten.`)
    }
    if (this.manifest) fs.writeFileSync(this.manifest, JSON.stringify({ marker: this.marker, cleaned: true }, null, 2))
  }
}
