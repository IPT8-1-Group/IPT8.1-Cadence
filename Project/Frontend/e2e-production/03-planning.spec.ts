import { test, expect } from './support/fixtures'
import { writes } from './support/settings'
import { assertStatus, call, enter, raw, responseFor, type Course, type Day, type Entry, type Module, type Outline } from './support/api'

test.describe('Eigene, kurzlebige Planungsdaten', () => {
  test.skip(!writes, 'Schreibtests deaktiviert: CADENCE_PROD_ALLOW_WRITES=true setzen.')

  test('[PROD-07] Modul im Browser erstellen, aendern, neu laden und loeschen', async ({ page, accounts, resources }) => {
    await enter(page, accounts.user, '/modules')
    await page.getByRole('button', { name: 'Neues Modul', exact: true }).click()
    const create = page.getByRole('dialog', { name: 'Neues Modul erstellen', exact: true })
    await create.getByPlaceholder('z. B. M321', { exact: true }).fill(resources.code)
    await create.getByPlaceholder('z. B. Verteilte Systeme', { exact: true }).fill(`${resources.marker} Modul`)
    await create.getByPlaceholder('Worum geht es in diesem Modul?', { exact: true }).fill(resources.marker)
    const pending = responseFor(page, 'POST', '/modules')
    await create.getByRole('button', { name: 'Modul erstellen', exact: true }).click()
    const response = await pending
    await assertStatus(response, 201)
    const module = resources.registerModule((await response.json() as { data: Module }).data)
    await expect(create).toBeHidden()

    await page.goto(`/moduledetail/${module.id}`)
    await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: resources.code })).toBeVisible()
    await page.getByRole('button', { name: 'Modul bearbeiten', exact: true }).click()
    const edit = page.getByRole('dialog', { name: 'Modul bearbeiten', exact: true })
    const title = `${resources.marker} Aktualisiert`
    await edit.getByPlaceholder('z. B. Verteilte Systeme', { exact: true }).fill(title)
    await edit.getByPlaceholder('Worum geht es in diesem Modul?', { exact: true }).fill(`${resources.marker} Beschreibung`)
    const patched = responseFor(page, 'PATCH', `/modules/${module.id}`)
    await edit.getByRole('button', { name: 'Änderungen speichern', exact: true }).click()
    await assertStatus(await patched, 200)
    await expect(edit).toBeHidden()
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 }).filter({ hasText: title })).toBeVisible()
    const saved = await call<{ data: Module }>(accounts.request, 'GET', `/modules/${module.id}`, accounts.user)
    expect(saved.data.title).toBe(title)
    expect(saved.data.description).toBe(`${resources.marker} Beschreibung`)

    await resources.preflight()
    const deleted = responseFor(page, 'DELETE', `/modules/${module.id}`)
    await page.getByRole('button', { name: 'Löschen', exact: true }).click()
    await assertStatus(await deleted, 204)
    await expect(page).toHaveURL(/\/modules$/)
    expect((await raw(accounts.request, 'GET', `/modules/${module.id}`, accounts.user)).status()).toBe(404)
  })

  test('[PROD-08] Klasse im Browser anlegen; Zuordnung und Kurstage bleiben gespeichert', async ({ page, accounts, resources }) => {
    const module = await resources.module()
    await enter(page, accounts.user, `/outlinePlanning/${module.id}`)
    await page.getByRole('button', { name: 'Klasse zum Modul hinzufügen', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: 'Klasse hinzufügen', exact: true })
    await dialog.getByLabel('Klassenname', { exact: true }).fill(`${resources.marker} Klasse`)
    await dialog.getByLabel('Erster Unterrichtstag', { exact: true }).fill('2030-01-14')
    await dialog.getByLabel('Beschreibung (optional)', { exact: true }).fill(resources.marker)
    const created = responseFor(page, 'POST', '/courses')
    await dialog.getByRole('button', { name: 'Klasse erstellen', exact: true }).click()
    const response = await created
    await assertStatus(response, 201)
    const course = resources.registerCourse(await response.json() as Course)
    // The UI issues separate POSTs to create its generated teaching days.
    // Register returned IDs even when a subsequent UI assertion fails.
    try { await expect(dialog).toBeHidden() }
    finally {
      const days = await call<Day[]>(accounts.request, 'GET', `/courses/${course.id}/days`, accounts.user)
      for (const day of days) resources.registerDay(day)
    }
    const days = await call<Day[]>(accounts.request, 'GET', `/courses/${course.id}/days`, accounts.user)
    expect(days.length).toBeGreaterThan(0)
    expect(days.every((day) => day.courseId === course.id)).toBe(true)
    expect(days.some((day) => day.date === Date.parse('2030-01-14T00:00:00Z') / 1000)).toBe(true)
    const initial = JSON.stringify(days)
    await page.reload()
    await expect(page.getByRole('columnheader', { name: course.title, exact: true })).toBeVisible()
    const persisted = await call<Course>(accounts.request, 'GET', `/courses/${course.id}`, accounts.user)
    expect(persisted.fk_module_id).toBe(module.id)
    expect(JSON.stringify(await call<Day[]>(accounts.request, 'GET', `/courses/${course.id}/days`, accounts.user))).toBe(initial)
  })

  test('[PROD-09] Thema erstellen, ueber UI verschieben und nach Reload aus DB pruefen', async ({ page, accounts, resources }) => {
    const module = await resources.module()
    const course = await resources.course(module.id)
    const day1 = await resources.day(course.id)
    const day2 = await resources.day(course.id)
    await enter(page, accounts.user, `/outlinePlanning/${module.id}`)
    // Content groups follow selected weekdays, not the number of class dates.
    await page.getByRole('button', { name: 'Wochentag hinzufügen', exact: true }).click()
    await page.getByRole('combobox', { name: 'Wochentag auswählen', exact: true }).selectOption('Dienstag')
    await expect(page.getByRole('button', { name: 'Dienstag entfernen', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Kurs hinzufügen', exact: true }).click()
    const create = page.getByRole('dialog', { name: 'Kurs hinzufügen', exact: true })
    await create.getByLabel('Titel', { exact: true }).fill(`${resources.marker} Thema`)
    await create.getByLabel('Beschreibung', { exact: true }).fill(resources.marker)
    const created = responseFor(page, 'POST', '/grobplanung')
    await create.getByRole('button', { name: 'Speichern', exact: true }).click()
    const createdResponse = await created
    await assertStatus(createdResponse, 201)
    const outline = resources.registerOutline(await createdResponse.json() as Outline)
    await expect(create).toBeHidden()
    const move = page.getByRole('combobox', { name: `Inhalt verschieben: ${outline.title}`, exact: true })
    await expect(move).toBeVisible()
    await expect(move.locator('option[value="1"]')).toHaveCount(1)
    const [moved] = await Promise.all([
      responseFor(page, 'PUT', `/grobplanung/module/${module.id}/layout`),
      move.selectOption('1'),
    ])
    await assertStatus(moved, 200)
    await page.reload()
    await expect(page.locator('tbody[data-planning-day="1"]').getByRole('combobox', {
      name: `Inhalt verschieben: ${outline.title}`, exact: true,
    })).toBeVisible()
    const saved = await call<Outline>(accounts.request, 'GET', `/grobplanung/${outline.id}`, accounts.user)
    expect(saved.day_index).toBe(1)
    expect(saved.fk_module).toBe(module.id)
    expect(day1.id).not.toBe(day2.id)
  })

  test('[PROD-10] Feinplanungszeile erstellen, Felder bearbeiten und Persistenz pruefen', async ({ page, accounts, resources }) => {
    const module = await resources.module()
    const course = await resources.course(module.id)
    const day = await resources.day(course.id)
    await enter(page, accounts.user, `/detailedplanning/${module.id}`)
    await page.getByRole('button', { name: 'Zeile hinzufügen', exact: true }).click()
    const create = page.getByRole('dialog', { name: 'Zeile hinzufügen', exact: true })
    const topic = `${resources.marker} Lektion`
    await create.getByLabel('Inhalt', { exact: true }).fill(topic)
    await create.getByLabel('Dauer in Minuten', { exact: true }).fill('30')
    await create.getByLabel('Methode', { exact: true }).fill('Partnerarbeit')
    await create.getByLabel('Mittel', { exact: true }).fill('Whiteboard')
    await create.getByLabel('Beschreibung', { exact: true }).fill(`${resources.marker} Beschreibung`)
    await create.getByLabel('Kommentar', { exact: true }).fill(`${resources.marker} Kommentar`)
    const created = responseFor(page, 'POST', '/feinplanung')
    await create.getByRole('button', { name: 'Speichern', exact: true }).click()
    const response = await created
    await assertStatus(response, 201)
    const entry = resources.registerEntry(await response.json() as Entry)
    await expect(create).toBeHidden()
    await page.getByRole('combobox', { name: `Aktionen für ${topic}`, exact: true }).selectOption('edit')
    const edit = page.getByRole('dialog', { name: 'Zeile bearbeiten', exact: true })
    await edit.getByLabel('Dauer in Minuten', { exact: true }).fill('45')
    await edit.getByLabel('Methode', { exact: true }).fill('Gruppenarbeit')
    await edit.getByLabel('Mittel', { exact: true }).fill('Beamer')
    await edit.getByLabel('Kommentar', { exact: true }).fill(`${resources.marker} Bearbeitet`)
    const updated = responseFor(page, 'PUT', `/feinplanung/${entry.id}`)
    await edit.getByRole('button', { name: 'Speichern', exact: true }).click()
    await assertStatus(await updated, 200)
    await expect(edit).toBeHidden()
    await page.reload()
    await expect(page.getByRole('combobox', { name: `Aktionen für ${topic}`, exact: true })).toBeVisible()
    await expect(page.getByRole('spinbutton', { name: `Dauer für ${topic} in Minuten`, exact: true })).toHaveValue('45')
    await expect(page.getByRole('combobox', { name: `Methode für ${topic}`, exact: true })).toHaveValue('Gruppenarbeit')
    await expect(page.getByRole('combobox', { name: `Mittel für ${topic}`, exact: true })).toHaveValue('Beamer')
    await expect(page.getByRole('textbox', { name: `Kommentar für ${topic}`, exact: true })).toHaveValue(`${resources.marker} Bearbeitet`)
    const plan = await call<{ entries: Entry[] }>(accounts.request, 'GET', `/feinplanung?dayId=${day.id}`, accounts.user)
    expect(plan.entries.filter((row) => row.id === entry.id)).toHaveLength(1)
    const saved = plan.entries.find((row) => row.id === entry.id)!
    expect(saved.fk_course_day).toBe(day.id)
    expect(saved.dur_min).toBe(45)
    expect(saved.method).toBe('Gruppenarbeit')
    expect(saved.medium).toBe('Beamer')
    expect(saved.desc).toBe(`${resources.marker} Beschreibung`)
    expect(saved.comment).toBe(`${resources.marker} Bearbeitet`)
  })
})
