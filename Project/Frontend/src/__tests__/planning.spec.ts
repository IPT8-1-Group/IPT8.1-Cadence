import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { courseDateKey, shiftDate, weekStart, weekNumber } from '@/utils/outlineWeek.ts'
import { lessonRange, lessonSlots } from '@/utils/planningTime.ts'
import {
  buildOutlineLessons,
  splitLessonSegments,
  readOutlineWeekdays,
  detailPlanningDays,
  emptyDetailDay,
} from '@/utils/outlineLessons.ts'
import { readContentPositions, buildOutlineGroups, moveOutlineContent } from '@/utils/outlineContentLayout.ts'
import { scheduleDates, validateCourseSchedule, initializeCourseSchedule } from '@/services/courseSchedule.ts'
import type { OutlineScheduleRow } from '@/types/grobplanung.ts'

beforeEach(() => {
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Grobplanung & Kurstermine', () => {
  it('[GROB-03] berechnet Kalenderwochen ueber Jahreswechsel und Datumswerte', () => {
    expect(courseDateKey(null)).toBeNull()
    expect(courseDateKey('2026-12-07')).toBe('2026-12-07')
    expect(shiftDate('2026-12-28', 7)).toBe('2027-01-04')
    expect(weekStart('2026-12-09')).toBe('2026-12-07')
    expect(weekNumber('2026-12-28')).toBe(53)
    expect(weekNumber('2027-01-04')).toBe(1)
  })

  it('[GROB-04/05] erzeugt Unterrichtstermine und lehnt ungueltige Eingaben ab', () => {
    expect(scheduleDates('2026-12-07', 3, [1, 3])).toEqual(['2026-12-07', '2026-12-09', '2026-12-14'])
    expect(() => scheduleDates('2026-12-07', 0, [1])).toThrow()
    expect(() => scheduleDates('2026-12-07', 366, [1])).toThrow()
    expect(() => scheduleDates('2026-12-07', 1.5, [1])).toThrow()
    expect(() => scheduleDates('2026-02-30', 2, [1])).toThrow()
    expect(() => scheduleDates('2038-01-18', 5, [1, 3])).toThrow()
    expect(() =>
      validateCourseSchedule({ firstDate: '2026-12-07', weekdays: [1], startTime: '11:45', endTime: '08:15' }, 2),
    ).toThrow()
  })

  it('[GROB-06] verwendet bei erneutem Speichern bereits vorhandene Kurstage', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([{ id: 10, courseId: 5, date: '2026-12-07', startTime: '08:15:00', endTime: '11:45:00', durationMin: 210 }]),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 11, courseId: 5, date: '2026-12-09', startTime: '08:15:00', endTime: '11:45:00', durationMin: 210 }),
          { status: 201 },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    await initializeCourseSchedule(5, 2, {
      firstDate: '2026-12-07',
      weekdays: [1, 3],
      startTime: '08:15',
      endTime: '11:45',
    })

    // 1x GET + nur 1x POST fuer den fehlenden zweiten Tag
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('[GROB-09/10] validiert gespeicherte Positionen und verschiebt Themen zwischen Tagen', () => {
    expect(readContentPositions('[{"outlineIds":[1],"dayIndex":0,"position":0}]')).toHaveLength(1)
    expect(readContentPositions('[{"outlineIds":[1,1],"dayIndex":0,"position":0}]')).toEqual([])
    expect(readContentPositions('defekt')).toEqual([])

    const makeRow = (id: number, dayIndex: number | null): OutlineScheduleRow => ({
      key: String(id),
      topic: { id, title: `Thema ${id}`, desc: null, fk_module: 1, fk_course: null, day_index: dayIndex, position: id - 1 },
      topics: new Map(),
      sessions: new Map(),
    })

    const groups = buildOutlineGroups([makeRow(1, 0), makeRow(2, null)], new Map(), ['Montag', 'Dienstag'], [])
    const moved = moveOutlineContent(groups, [], { key: '2', dayIndex: 0, index: 1 })
    expect(moved.find((p) => p.outlineIds[0] === 2)).toMatchObject({ dayIndex: 0, position: 1 })
    expect(readOutlineWeekdays('defekt')).toEqual(['Montag'])
  })
})

describe('Feinplanung & Zeitberechnung', () => {
  it('[FEIN-01/10] leitet Lektionen ab und teilt Eintraege an Grenzen auf', () => {
    const row = (id: number, title: string): OutlineScheduleRow => ({
      key: String(id),
      topic: { id, title, desc: null, fk_module: 1, fk_course: null, day_index: 0, position: id - 1 },
      topics: new Map(),
      sessions: new Map(),
    })

    const lessons = buildOutlineLessons([row(1, 'Logische Gatter'), row(2, 'Wahrheitstabellen')], '08:15')
    expect(lessons[0]?.title).toBe('L1 - Logische Gatter')
    expect(lessons[1]?.start).toBe('09:00')
    expect(lessonRange(30, 60)).toBe('L1 · 30′ bis L2 · 15′')
    expect(lessonSlots('08:15', 90)).toHaveLength(2)

    const split = splitLessonSegments(30, 60, lessons)
    expect(split).toHaveLength(2)
    expect(split[0]).toMatchObject({ number: 1, range: '30–45′', duration: 15 })
    expect(split[1]).toMatchObject({ number: 2, range: '0–15′', duration: 15 })

    const overflow = splitLessonSegments(80, 100, lessons)
    expect(overflow[1]).toMatchObject({ key: 'unassigned', number: null, duration: 10 })
    expect(splitLessonSegments(10, 10, lessons)).toEqual([])
  })

  it('[FEIN-03/11] ergaenzt virtuelle Tage und erstellt leere Kapazitaets-Summary', () => {
    const days = detailPlanningDays(
      [{ id: 1, courseId: 10, date: '2026-12-07', startTime: '08:15', endTime: '11:45', durationMin: 210 }],
      [
        { key: 'day-0', dayIndex: 0, label: '1. Tag', rows: [] },
        { key: 'day-1', dayIndex: 1, label: '2. Tag', rows: [] },
      ],
      10,
    )

    expect(days).toHaveLength(2)
    expect(days[1]!.id).toBeLessThan(0)
    expect(emptyDetailDay(days[1]!).summary).toMatchObject({
      totalDurationMin: 0,
      availableDurationMin: 210,
      isOverCapacity: false,
    })
  })
})
