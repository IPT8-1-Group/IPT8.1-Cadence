import { describe, it, expect, vi, afterEach } from 'vitest'
import { courseDateKey, shiftDate, weekStart, weekNumber } from '@/utils/outlineWeek.ts'
import { lessonRange, lessonSlots } from '@/utils/planningTime.ts'
import { buildOutlineLessons, splitLessonSegments, readOutlineWeekdays } from '@/utils/outlineLessons.ts'
import { readContentPositions } from '@/utils/outlineContentLayout.ts'
import { scheduleDates, validateCourseSchedule } from '@/services/courseSchedule.ts'
import { getThemePreference, applyThemePreference } from '@/utils/theme.ts'
import { notification, undoNotification } from '@/utils/notification.ts'
import { showUndoableAction } from '@/utils/undoableAction.ts'

afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  localStorage.clear()
  notification.value = null
})

describe('Planungs-Utils', () => {
  it('berechnet Daten, Wochen und Lektionen', () => {
    expect(courseDateKey(null)).toBeNull()
    expect(shiftDate('2026-12-28', 7)).toBe('2027-01-04')
    expect(weekStart('2026-12-09')).toBe('2026-12-07')
    expect(weekNumber('2026-12-28')).toBe(53)
    expect(lessonRange(30, 60)).toBe('L1 · 30′ bis L2 · 15′')
    expect(lessonSlots('08:15', 90)).toHaveLength(2)
  })

  it('teilt Einträge über Lektionsgrenzen auf', () => {
    const row = (id: number, title: string) => ({
      key: String(id),
      topic: { id, title, desc: null, fk_module: 1, fk_course: null, day_index: 0, position: id - 1 },
      topics: new Map(),
      sessions: new Map(),
    })
    const lessons = buildOutlineLessons([row(1, 'Gatter'), row(2, 'Tabellen')], '08:15')
    const segments = splitLessonSegments(30, 60, lessons)

    expect(segments.map((s) => s.duration)).toEqual([15, 15])
    expect(splitLessonSegments(80, 100, lessons)[1]?.key).toBe('unassigned')
    expect(readOutlineWeekdays('ungültig')).toEqual(['Montag'])
    expect(readContentPositions('[{"outlineIds":[1],"dayIndex":0,"position":0}]')).toHaveLength(1)
  })

  it('erzeugt und validiert Kurstermine', () => {
    expect(scheduleDates('2026-12-07', 3, [1, 3])).toEqual(['2026-12-07', '2026-12-09', '2026-12-14'])
    expect(() => scheduleDates('2026-12-07', 0, [1])).toThrow()
    expect(() =>
      validateCourseSchedule({ firstDate: '2026-12-07', weekdays: [1], startTime: '11:45', endTime: '08:15' }, 2),
    ).toThrow()
  })
})

describe('Theme & Undo', () => {
  it('speichert Theme und fällt bei ungültigem Wert auf light zurück', () => {
    localStorage.setItem('cadence-theme', 'nope')
    expect(getThemePreference()).toBe('light')
    applyThemePreference('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('bricht Commit bei Undo innerhalb von 6 Sekunden ab', async () => {
    vi.useFakeTimers()
    const commit = vi.fn().mockResolvedValue(undefined)
    const undo = vi.fn()

    showUndoableAction({ message: 'Gelöscht', undoMessage: 'Zurück', undo, commit })
    await vi.advanceTimersByTimeAsync(5000)
    await undoNotification()
    await vi.advanceTimersByTimeAsync(2000)

    expect(undo).toHaveBeenCalledTimes(1)
    expect(commit).not.toHaveBeenCalled()
  })
})
