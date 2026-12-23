import { expect, test, type Page } from '@playwright/test'

const user = {
  id: 101,
  firstName: 'Anna',
  lastName: 'Test',
  email: 'anna@schule.test',
  role: 'user',
  active: true,
  institution: 'BFS',
  jobTitle: 'Lehrperson',
}
const module = {
  id: 1,
  code: 'M321',
  title: 'Verteilte Systeme',
  description: 'Übung für mehrere Lektionen '.repeat(10),
  learningObjectives: [],
  assessments: [],
  externalUrl: null,
  courseCount: 1,
  statistics: { courseCount: 1, dayCount: 1, detailedEntryCount: 0 },
}
const day = {
  id: 11,
  courseId: 2,
  date: '2026-12-07',
  startTime: '08:15',
  endTime: '11:45',
  durationMin: 210,
}
const course = { id: 2, title: 'Klasse 2', desc: null, fk_module_id: 1 }
const title = 'Einführung in verteilte Systeme'

async function routeApi(page: Page, includeTopic = false) {
  const layouts: unknown[] = []
  const topic = {
    id: 81,
    title: 'Logische Gatter',
    desc: null,
    fk_module: 1,
    fk_course: null,
    day_index: null as number | null,
    position: 0,
  }
  const logins: unknown[] = []
  const profiles: (string | undefined)[] = []
  const unexpected: string[] = []
  let row: { id: number; topic: string; dur_min: number; fk_course_day: number } | undefined
  await page.route(
    (url) => url.pathname.startsWith('/api/'),
    async (route) => {
      const request = route.request()
      const path = new URL(request.url()).pathname
      if (path === '/api/auth/login' && request.method() === 'POST') {
        logins.push(request.postDataJSON())
        await route.fulfill({
          json: { token: 'browser-token', private_key: 'browser-private', user },
        })
      } else if (path === '/api/auth/me') {
        profiles.push(request.headers().authorization)
        await route.fulfill({ json: { user } })
      } else if (path === '/api/modules') {
        await route.fulfill({
          json: { data: [module], pagination: { page: 1, pageSize: 20, total: 1 } },
        })
      } else if (path === '/api/modules/1') {
        await route.fulfill({ json: { data: module } })
      } else if (path === '/api/courses') {
        await route.fulfill({ json: [course] })
      } else if (path === '/api/courses/2/days') {
        await route.fulfill({ json: [day] })
      } else if (path === '/api/grobplanung/module/1/layout' && request.method() === 'PUT') {
        const layout = request.postDataJSON() as { positions: { dayIndex: number | null }[] }
        layouts.push(layout)
        topic.day_index = layout.positions[0]!.dayIndex
        await route.fulfill({ status: 204 })
      } else if (
        path === '/api/grobplanung' &&
        new URL(request.url()).searchParams.has('moduleId')
      ) {
        await route.fulfill({ json: includeTopic ? [topic] : [] })
      } else if (path === '/api/grobplanung' || path === '/api/grobplanung/course/2/placements') {
        await route.fulfill({ json: [] })
      } else if (path === '/api/feinplanung' && request.method() === 'POST') {
        row = { ...request.postDataJSON(), id: 9 }
        await route.fulfill({ status: 201, json: row })
      } else if (
        path === '/api/feinplanung' &&
        new URL(request.url()).searchParams.get('dayId') === '11'
      ) {
        await route.fulfill({
          json: {
            day: { ...day, availableDurationMin: 210 },
            summary: {
              totalDurationMin: row?.dur_min ?? 0,
              availableDurationMin: 210,
              remainingMin: 210 - (row?.dur_min ?? 0),
              isOverCapacity: false,
            },
            entries: row
              ? [{ ...row, startMinute: 0, endMinute: row.dur_min, timeRange: '08:15–08:30' }]
              : [],
          },
        })
      } else {
        unexpected.push(`${request.method()} ${path}`)
        await route.fulfill({
          status: 501,
          json: { error: 'Nicht erwarteter Request im Browsertest' },
        })
      }
    },
  )
  return { logins, profiles, unexpected, layouts }
}

test('[AUTH-01/02/03/09] blockiert ungültige E-Mail, meldet mit Enter an und stellt Sitzung nach Reload wieder her', async ({
  page,
}) => {
  const api = await routeApi(page)
  await page.goto('/login')
  await page.locator('#email').fill('ungültig')
  await page.locator('#password').fill('Beispiel123!')
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click()
  await expect(page.locator('#email:invalid')).toBeVisible()
  expect(api.logins).toEqual([])
  await page.locator('#email').fill(user.email)
  await page.locator('#password').press('Enter')
  await expect(page).toHaveURL(/\/dashboard$/)
  expect(api.logins).toEqual([{ email: user.email, password: 'Beispiel123!' }])
  expect(
    await page.evaluate(() => ({
      token: sessionStorage.getItem('cadence.jwt'),
      local: Object.values(localStorage),
      session: Object.values(sessionStorage),
    })),
  ).toEqual({
    token: 'browser-token',
    local: expect.not.arrayContaining(['browser-private']),
    session: ['browser-token'],
  })
  await page.reload()
  await expect(page).toHaveURL(/\/dashboard$/)
  expect(api.profiles).toContain('Bearer browser-token')
  expect(api.unexpected).toEqual([])
})

test('[FEIN-04/UI-01/UI-02] erfasst Ablaufzeile auf schmalem Bildschirm und lädt den gemockten Stand erneut', async ({
  page,
}) => {
  const api = await routeApi(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => sessionStorage.setItem('cadence.jwt', 'browser-token'))
  await page.goto('/detailedplanning/1')
  const add = page.getByRole('button', { name: 'Zeile hinzufügen' })
  await expect(add).toBeInViewport()
  await add.focus()
  await add.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Zeile hinzufügen' })
  await expect(dialog.getByLabel('Inhalt', { exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await add.click()
  await dialog.getByLabel('Inhalt', { exact: true }).fill(title)
  await dialog.getByRole('button', { name: 'Speichern' }).click()
  await expect(page.getByRole('combobox', { name: `Aktionen für ${title}` })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('combobox', { name: `Aktionen für ${title}` })).toBeVisible()
  expect(api.unexpected).toEqual([])
})

test('[UI-05] leitet von der 404-Seite zum Login und erhält Browserhistorie', async ({ page }) => {
  await page.goto('/unbekannt')
  const dashboard = page.getByRole('link', { name: 'Zum Dashboard' })
  await expect(dashboard).toBeVisible()
  await dashboard.click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goBack()
  await expect(dashboard).toBeVisible()
})

test('[GROB-09] verschiebt ein Thema mit der Maus über den Griff und speichert die Zielgruppe', async ({
  page,
}) => {
  const api = await routeApi(page, true)
  await page.addInitScript(() => sessionStorage.setItem('cadence.jwt', 'browser-token'))
  await page.goto('/outlinePlanning/1')
  const target = page.getByRole('list', { name: 'Inhalte 1. Tag' })
  const topic = page.getByRole('listitem').filter({ hasText: 'Logische Gatter' })
  const handle = topic.getByRole('button', { name: 'Thema verschieben: Logische Gatter' })
  await handle.scrollIntoViewIfNeeded()
  await expect(target).toBeInViewport()
  const sourceBox = await handle.boundingBox()
  const targetBox = await target.boundingBox()
  expect(sourceBox).not.toBeNull()
  expect(targetBox).not.toBeNull()
  const x = sourceBox!.x + sourceBox!.width / 2
  const y = sourceBox!.y + sourceBox!.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 8, y, { steps: 4 })
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, {
    steps: 20,
  })
  await page.mouse.up()
  await expect(target.getByRole('listitem')).toHaveText(/Logische Gatter/)
  expect(api.layouts).toEqual([{ positions: [{ outlineId: 81, dayIndex: 0, position: 0 }] }])
  expect(api.unexpected).toEqual([])
})
