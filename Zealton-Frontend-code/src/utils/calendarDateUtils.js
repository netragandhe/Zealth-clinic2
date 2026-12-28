import dayjs from 'dayjs'

export const WEEK_START_STORAGE_KEY = 'zealth_practitioner_calendar_week_start_monday'

/**
 * Returns the start of the week containing `dateObj`, respecting `weekStartsOnMonday`.
 * Preserves the exact calendar day without timezone shifts.
 */
export function getWeekStartDate(dateObj, weekStartsOnMonday = true) {
  const d = dayjs(dateObj).startOf('day')
  const dayOfWeek = d.day() // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const offset = weekStartsOnMonday ? (dayOfWeek + 6) % 7 : dayOfWeek
  return d.subtract(offset, 'day')
}

/**
 * Returns today's local date at start of day (avoids timezone drift).
 */
export function getTodayLocal() {
  return dayjs().startOf('day')
}

/**
 * Returns the visible days array for the practitioner calendar grid.
 */
export function getVisibleCalendarDays(anchorDate, viewMode, weekStartsOnMonday = true, visibleDaysSelected = null) {
  const anchor = dayjs(anchorDate).startOf('day')
  let days = []

  if (viewMode === '1 Day') {
    days = [anchor]
  } else if (viewMode === '5 Days') {
    const start = getWeekStartDate(anchor, weekStartsOnMonday)
    days = Array.from({ length: 5 }, (_, i) => start.add(i, 'day'))
  } else if (viewMode === '7 Days') {
    const start = getWeekStartDate(anchor, weekStartsOnMonday)
    days = Array.from({ length: 7 }, (_, i) => start.add(i, 'day'))
  } else if (viewMode === '14 Days') {
    const start = getWeekStartDate(anchor, weekStartsOnMonday)
    days = Array.from({ length: 14 }, (_, i) => start.add(i, 'day'))
  } else if (viewMode === '30 Days') {
    const start = anchor.startOf('month')
    days = Array.from({ length: 30 }, (_, i) => start.add(i, 'day'))
  } else {
    const start = getWeekStartDate(anchor, weekStartsOnMonday)
    days = Array.from({ length: 7 }, (_, i) => start.add(i, 'day'))
  }

  if (viewMode === '5 Days' && Array.isArray(visibleDaysSelected)) {
    return days.filter((d) => visibleDaysSelected.includes(d.format('dddd')))
  }
  return days
}

/**
 * Validates saved practitioner IDs against the currently loaded clinic practitioners list.
 * Prevents stale cross-user or cross-clinic IDs in localStorage from hiding all columns.
 */
export function filterValidPractitionerIds(savedIds, practitionersList) {
  if (!Array.isArray(savedIds) || !Array.isArray(practitionersList) || practitionersList.length === 0) {
    return []
  }
  const allowed = new Set(practitionersList.map((p) => p.id))
  return savedIds.filter((id) => allowed.has(id))
}
