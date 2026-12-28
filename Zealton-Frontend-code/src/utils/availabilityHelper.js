import dayjs from 'dayjs'

const WEEKDAYS_ORDERED = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const WEEKDAY_SHORT = {
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat',
  Sunday: 'Sun',
}

const parseTimeToMinutes = (timeStr) => {
  if (!timeStr || typeof timeStr !== 'string') return null
  const raw = timeStr.trim()
  if (!raw) return null

  const ampmMatch = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10)
    const m = parseInt(ampmMatch[2], 10)
    const period = ampmMatch[3].toUpperCase()
    if (h < 1 || h > 12 || m < 0 || m > 59) return null
    if (period === 'AM') {
      if (h === 12) h = 0
    } else if (h !== 12) {
      h += 12
    }
    return h * 60 + m
  }

  const match24 = raw.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/)
  if (match24) {
    const h = parseInt(match24[1], 10)
    const m = parseInt(match24[2], 10)
    if (h < 0 || h > 23 || m < 0 || m > 59) return null
    return h * 60 + m
  }

  return null
}

const parseAvailabilityValue = (rawAvailability) => {
  if (!rawAvailability) return null
  let avail = rawAvailability
  if (typeof avail === 'string') {
    try {
      avail = JSON.parse(avail)
    } catch {
      return null
    }
  }
  return avail && typeof avail === 'object' ? avail : null
}

const findDayConfig = (avail, dayNameCap) => {
  if (!avail || !dayNameCap) return null
  const dayNameLower = String(dayNameCap).toLowerCase()

  if (Array.isArray(avail)) {
    return (
      avail.find(
        (item) =>
          item &&
          ((item.day && String(item.day).toLowerCase() === dayNameLower) ||
            (item.dayName && String(item.dayName).toLowerCase() === dayNameLower))
      ) || null
    )
  }

  if (typeof avail === 'object') {
    let dayConfig = avail[dayNameCap] || avail[dayNameLower]
    if (!dayConfig) {
      const matchKey = Object.keys(avail).find((k) => k && k.toLowerCase() === dayNameLower)
      if (matchKey) dayConfig = avail[matchKey]
    }
    return dayConfig && typeof dayConfig === 'object' ? dayConfig : null
  }

  return null
}

const isDayConfigOff = (dayConfig) => {
  if (!dayConfig || typeof dayConfig !== 'object') return false
  return (
    dayConfig.available === false ||
    dayConfig.enabled === false ||
    dayConfig.isWorking === false ||
    dayConfig.isAvailable === false ||
    dayConfig.closed === true
  )
}

/**
 * Check if a practitioner is available on a given dayjs date and optional time.
 * Preserves legacy default-available behavior when no schedule is set (used by staff calendars).
 */
export const isPractitionerAvailable = (prac, dayJsObj, hour = null, minute = 0) => {
  if (!prac || !prac.availability || !dayJsObj) return true

  const avail = parseAvailabilityValue(prac.availability)
  if (!avail) return true

  const dayNameCap = typeof dayJsObj?.format === 'function' ? dayJsObj.format('dddd') : dayjs(dayJsObj).format('dddd')
  const dayConfig = findDayConfig(avail, dayNameCap)

  if (!dayConfig) return true
  if (isDayConfigOff(dayConfig)) return false

  if (hour !== null && (dayConfig.startTime || dayConfig.start) && (dayConfig.endTime || dayConfig.end)) {
    const startTotalMins = parseTimeToMinutes(dayConfig.startTime || dayConfig.start)
    const endTotalMins = parseTimeToMinutes(dayConfig.endTime || dayConfig.end)

    if (startTotalMins !== null && endTotalMins !== null) {
      const slotTotalMins = hour * 60 + minute
      if (slotTotalMins < startTotalMins || slotTotalMins >= endTotalMins) {
        return false
      }
    }
  }

  return true
}

/**
 * Strict schedule check for dynamic patient booking:
 * returns true ONLY when the practitioner has an explicit working schedule with valid hours on that weekday.
 */
export const isPractitionerScheduledOnDay = (prac, dayJsObj) => {
  if (!prac || !dayJsObj) return false
  const avail = parseAvailabilityValue(prac.availability)
  if (!avail) return false
  if (Array.isArray(avail) && avail.length === 0) return false
  if (!Array.isArray(avail) && Object.keys(avail).length === 0) return false

  const dayNameCap = typeof dayJsObj?.format === 'function' ? dayJsObj.format('dddd') : dayjs(dayJsObj).format('dddd')
  const dayConfig = findDayConfig(avail, dayNameCap)
  if (!dayConfig || isDayConfigOff(dayConfig)) return false

  const startMins = parseTimeToMinutes(dayConfig.startTime || dayConfig.start || dayConfig.open)
  const endMins = parseTimeToMinutes(dayConfig.endTime || dayConfig.end || dayConfig.close)
  return startMins !== null && endMins !== null && endMins > startMins
}

/**
 * Summarizes configured working days for a practitioner (derived strictly from stored availability).
 */
export const getPractitionerWorkingDaysSummary = (prac) => {
  const avail = parseAvailabilityValue(prac?.availability)
  if (!avail) return { hasSchedule: false, days: [], label: 'No working schedule configured' }

  const workingDays = WEEKDAYS_ORDERED.filter((dayName) => {
    const dayConfig = findDayConfig(avail, dayName)
    if (!dayConfig || isDayConfigOff(dayConfig)) return false
    const startMins = parseTimeToMinutes(dayConfig.startTime || dayConfig.start || dayConfig.open)
    const endMins = parseTimeToMinutes(dayConfig.endTime || dayConfig.end || dayConfig.close)
    return startMins !== null && endMins !== null && endMins > startMins
  })

  if (workingDays.length === 0) {
    return { hasSchedule: false, days: [], label: 'No working days configured' }
  }

  return {
    hasSchedule: true,
    days: workingDays,
    label: workingDays.map((d) => WEEKDAY_SHORT[d]).join(', '),
  }
}

/**
 * Get availability summary label for a practitioner on a given date
 */
export const getPractitionerDayStatus = (prac, dayJsObj) => {
  if (!prac || !prac.availability || !dayJsObj) return { isAvailable: true, label: 'Available' }

  const isDayAvail = isPractitionerAvailable(prac, dayJsObj, null)
  if (!isDayAvail) {
    const dayLabel = typeof dayJsObj?.format === 'function' ? dayJsObj.format('dddd') : dayjs(dayJsObj).format('dddd')
    return { isAvailable: false, label: 'Day Off', reason: `${prac.name || 'Practitioner'} is unavailable on ${dayLabel}s` }
  }

  return { isAvailable: true, label: 'Working' }
}
