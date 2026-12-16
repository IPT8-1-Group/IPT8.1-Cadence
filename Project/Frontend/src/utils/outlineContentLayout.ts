import type { Course } from '@/types/course'
import type {
  Grobplanung,
  MoveOutlineContentRequest,
  OutlineClassPlan,
  OutlineContentPosition,
  OutlinePlanningGroup,
  OutlineScheduleRow,
  OutlineScheduleSession,
} from '@/types/grobplanung'
import { courseDateKey } from '@/utils/outlineWeek'

export function buildOutlineRows(
  courses: Course[],
  plans: ReadonlyMap<number, OutlineClassPlan>,
): OutlineScheduleRow[] {
  // Topics have stable module IDs; equal titles remain separate topics.
  const topics = new Map<number, Grobplanung>()
  for (const plan of plans.values()) for (const topic of plan.outlines) topics.set(topic.id, topic)
  return buildModuleOutlineRows([...topics.values()], courses, plans)
}

export function buildModuleOutlineRows(
  outlines: Grobplanung[],
  courses: Course[],
  plans: ReadonlyMap<number, OutlineClassPlan>,
): OutlineScheduleRow[] {
  return [...outlines].sort((a, b) => a.position - b.position || a.id - b.id).map(topic => {
    const row: OutlineScheduleRow = {
      key: String(topic.id), topic, topics: new Map(), sessions: new Map(),
    }
    for (const course of courses) {
      const plan = plans.get(course.id)
      row.topics.set(course.id, topic)
      const sessions: OutlineScheduleSession[] = []
      for (const placement of plan?.placements ?? []) {
        if (placement.outlineId !== topic.id) continue
        const index = plan!.days.findIndex(day => day.id === placement.dayId)
        const day = plan!.days[index]
        if (day) sessions.push({ day, dateKey: courseDateKey(day.date), number: index + 1 })
      }
      row.sessions.set(course.id, sessions.sort((a, b) => a.number - b.number))
    }
    return row
  })
}

function matches(position: OutlineContentPosition, row: OutlineScheduleRow) {
  return position.outlineIds.includes(row.topic.id)
}

export function resolveContentPositions(
  rows: OutlineScheduleRow[],
  _plans: ReadonlyMap<number, OutlineClassPlan>,
  _saved: OutlineContentPosition[],
): OutlineContentPosition[] {
  return rows.map(row => ({
    outlineIds: [row.topic.id],
    dayIndex: row.topic.day_index,
    position: row.topic.position,
  }))
}

export function readContentPositions(json: string | null): OutlineContentPosition[] {
  if (!json) return []
  try {
    const value: unknown = JSON.parse(json)
    if (!Array.isArray(value)) return []
    const seen = new Set<number>()
    const result: OutlineContentPosition[] = []
    for (const item of value) {
      if (
        !item ||
        !Array.isArray(item.outlineIds) ||
        !item.outlineIds.length ||
        !item.outlineIds.every(
          (id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
        ) ||
        new Set(item.outlineIds).size !== item.outlineIds.length ||
        item.outlineIds.some((id: number) => seen.has(id)) ||
        (item.dayIndex !== null && (!Number.isInteger(item.dayIndex) || item.dayIndex < 0)) ||
        !Number.isInteger(item.position) ||
        item.position < 0
      )
        return []
      item.outlineIds.forEach((id: number) => seen.add(id))
      result.push({
        outlineIds: [...item.outlineIds],
        dayIndex: item.dayIndex,
        position: item.position,
      })
    }
    return result
  } catch {
    return []
  }
}

export function buildOutlineGroups(
  rows: OutlineScheduleRow[],
  _plans: ReadonlyMap<number, OutlineClassPlan>,
  dayNames: string[],
  positions: OutlineContentPosition[],
): OutlinePlanningGroup[] {
  const dayCount = Math.max(dayNames.length, ...rows.map(row => (row.topic.day_index ?? -1) + 1))
  const groups: OutlinePlanningGroup[] = Array.from({ length: dayCount }, (_, dayIndex) => ({
    key: `day-${dayIndex}`,
    dayIndex,
    label: `${dayIndex + 1}. Tag`,
    rows: [],
  }))
  const unassigned: OutlinePlanningGroup = {
    key: 'unassigned',
    dayIndex: null,
    label: 'Nicht zugeordnet',
    rows: [],
  }
  const order = new Map<string, number>()
  for (const [index, row] of rows.entries()) {
    const saved = positions.find((position) => matches(position, row))
    let dayIndex = saved?.dayIndex
    if (dayIndex === undefined) dayIndex = row.topic.day_index
    const group = dayIndex !== null ? (groups[dayIndex] ?? unassigned) : unassigned
    group.rows.push(row)
    order.set(row.key, saved?.position ?? index)
  }
  for (const group of [...groups, unassigned])
    group.rows.sort((a, b) => order.get(a.key)! - order.get(b.key)!)
  return [...groups, unassigned]
}

export function moveOutlineContent(
  groups: OutlinePlanningGroup[],
  positions: OutlineContentPosition[],
  request: MoveOutlineContentRequest,
): OutlineContentPosition[] {
  const source = groups.find((group) => group.rows.some((row) => row.key === request.key))
  const target = groups.find((group) => group.dayIndex === request.dayIndex)
  if (!source || !target || !Number.isInteger(request.index)) return positions
  const sourceIndex = source.rows.findIndex((row) => row.key === request.key)
  const item = source.rows[sourceIndex]!
  const copies = groups.map((group) => ({
    ...group,
    rows: group.rows.filter((row) => row.key !== request.key),
  }))
  const destination = copies.find((group) => group.key === target.key)!
  const index = request.index - (source.key === target.key && sourceIndex < request.index ? 1 : 0)
  destination.rows.splice(Math.max(0, Math.min(index, destination.rows.length)), 0, item)
  const dayCount = groups.filter((group) => group.dayIndex !== null).length
  return copies.flatMap((group) =>
    group.rows.map((row, position) => {
      const saved = positions.find((entry) => matches(entry, row))
      // Ausgeblendete Tage werden beim erneuten Hinzufügen eines Wochentags wiederhergestellt.
      if (
        row.key !== request.key &&
        group.dayIndex === null &&
        saved?.dayIndex !== null &&
        saved?.dayIndex !== undefined &&
        saved.dayIndex >= dayCount
      )
        return saved
      return {
        outlineIds: [row.topic.id],
        dayIndex: group.dayIndex,
        position,
      }
    }),
  )
}
