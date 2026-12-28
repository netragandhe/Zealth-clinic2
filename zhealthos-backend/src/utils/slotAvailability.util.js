const {
  normalizeTimeTo24h,
  timeToMinutes,
  minutesTo24h,
  hasTimeOverlap,
} = require('./appointmentTime.util')

const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]

const DEFAULT_FALLBACK_TIMEZONE = 'Australia/Melbourne'
const DEFAULT_FALLBACK_TIMEZONE_LABEL = 'AEDT'

const TIMEZONE_ALIAS_MAP = {
  AEDT: 'Australia/Melbourne',
  AEST: 'Australia/Sydney',
  ACDT: 'Australia/Adelaide',
  ACST: 'Australia/Adelaide',
  AWST: 'Australia/Perth',
  NZDT: 'Pacific/Auckland',
  NZST: 'Pacific/Auckland',
  IST: 'Asia/Kolkata',
  UTC: 'UTC',
  GMT: 'UTC',
}

/**
 * Strictly validates and splits a calendar date string ("YYYY-MM-DD").
 * Returns null if format or calendar day (e.g. Feb 30) is invalid.
 */
const parseCalendarDate = (dateStr) => {
  if (!dateStr || typeof dateStr !== 'string') return null
  const trimmed = dateStr.trim().split('T')[0]
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null

  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0))
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null
  }

  return {
    date: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    year,
    month,
    day,
    dayIndex: probe.getUTCDay(),
    weekday: WEEKDAYS[probe.getUTCDay()],
  }
}

/**
 * Resolves a stored Branch.timezone value (which may be an IANA zone,
 * an Australian abbreviation like "AEDT"/"AEST", or descriptive text
 * like "AEST (Sydney/Brisbane/Melbourne Standard)") to a valid IANA timezone.
 */
const resolveIanaTimezone = (rawTimezone) => {
  const raw = typeof rawTimezone === 'string' ? rawTimezone.trim() : ''
  if (!raw) {
    return {
      ianaTimezone: DEFAULT_FALLBACK_TIMEZONE,
      label: DEFAULT_FALLBACK_TIMEZONE_LABEL,
    }
  }

  // 1. Direct valid IANA identifier check
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw }).format(new Date())
    return { ianaTimezone: raw, label: raw }
  } catch (_) {
    // Fall through to alias resolution
  }

  // 2. Prefix / token match against known timezone abbreviations
  const upper = raw.toUpperCase()
  for (const [alias, iana] of Object.entries(TIMEZONE_ALIAS_MAP)) {
    if (upper === alias || upper.startsWith(`${alias} `) || upper.startsWith(`${alias}(`)) {
      return { ianaTimezone: iana, label: alias }
    }
  }

  if (upper.includes('MELBOURNE')) return { ianaTimezone: 'Australia/Melbourne', label: raw }
  if (upper.includes('SYDNEY')) return { ianaTimezone: 'Australia/Sydney', label: raw }
  if (upper.includes('BRISBANE')) return { ianaTimezone: 'Australia/Brisbane', label: raw }
  if (upper.includes('ADELAIDE')) return { ianaTimezone: 'Australia/Adelaide', label: raw }
  if (upper.includes('PERTH')) return { ianaTimezone: 'Australia/Perth', label: raw }

  return {
    ianaTimezone: DEFAULT_FALLBACK_TIMEZONE,
    label: raw,
  }
}

/**
 * Returns the current wall-clock date ("YYYY-MM-DD") and minutes since midnight
 * in the specified IANA timezone.
 */
const getNowInTimezone = (ianaTimezone, now = new Date()) => {
  const safeNow = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date()
  let tz = ianaTimezone || DEFAULT_FALLBACK_TIMEZONE
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(safeNow)
  } catch (_) {
    tz = DEFAULT_FALLBACK_TIMEZONE
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(safeNow)

  const getPart = (type) => parts.find((p) => p.type === type)?.value || '00'
  const year = getPart('year')
  const month = getPart('month')
  const day = getPart('day')
  let hour = Number(getPart('hour'))
  if (hour === 24) hour = 0
  const minute = Number(getPart('minute'))

  return {
    date: `${year}-${month}-${day}`,
    minutes: hour * 60 + minute,
    time24h: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  }
}

const isDateInPast = (calendarDateStr, ianaTimezone, now = new Date()) => {
  const parsed = parseCalendarDate(calendarDateStr)
  if (!parsed) return true
  const current = getNowInTimezone(ianaTimezone, now)
  return parsed.date < current.date
}

const isSlotInPast = (calendarDateStr, startTime24h, ianaTimezone, now = new Date()) => {
  const parsed = parseCalendarDate(calendarDateStr)
  if (!parsed) return true
  const current = getNowInTimezone(ianaTimezone, now)
  if (parsed.date < current.date) return true
  if (parsed.date > current.date) return false
  const startMins = timeToMinutes(startTime24h)
  if (startMins === null) return true
  return startMins <= current.minutes
}

const formatTime12h = (time24h) => {
  const norm = normalizeTimeTo24h(time24h)
  if (!norm) return String(time24h || '')
  const [h, m] = norm.split(':').map(Number)
  const period = h >= 12 ? 'PM' : 'AM'
  const hour12 = h % 12 === 0 ? 12 : h % 12
  return `${hour12}:${String(m).padStart(2, '0')} ${period}`
}

/**
 * Parses Practitioner.availability JSON (supports object map keyed by weekday
 * AND array of day entries; handles available/enabled/isWorking/isAvailable/closed
 * flags and both 24-hour and 12-hour time strings).
 *
 * Strictly avoids fabricating fake schedules when no schedule is configured.
 */
const extractDaySchedule = (rawAvailability, weekdayName, practitionerName = 'This practitioner') => {
  if (!rawAvailability) {
    return {
      hasSchedule: false,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `No working schedule is configured for ${practitionerName}.`,
    }
  }

  let avail = rawAvailability
  if (typeof avail === 'string') {
    try {
      avail = JSON.parse(avail)
    } catch (_) {
      return {
        hasSchedule: false,
        isWorkingDay: false,
        startTime: null,
        endTime: null,
        startMins: null,
        endMins: null,
        reason: `Working schedule configuration for ${practitionerName} is invalid.`,
      }
    }
  }

  const targetLower = String(weekdayName || '').trim().toLowerCase()
  let dayConfig = null

  if (Array.isArray(avail)) {
    if (avail.length === 0) {
      return {
        hasSchedule: false,
        isWorkingDay: false,
        startTime: null,
        endTime: null,
        startMins: null,
        endMins: null,
        reason: `No working schedule is configured for ${practitionerName}.`,
      }
    }
    dayConfig = avail.find(
      (item) =>
        item &&
        typeof item === 'object' &&
        (String(item.day || '').trim().toLowerCase() === targetLower ||
          String(item.dayName || '').trim().toLowerCase() === targetLower)
    )
  } else if (typeof avail === 'object' && avail !== null) {
    const keys = Object.keys(avail)
    if (keys.length === 0) {
      return {
        hasSchedule: false,
        isWorkingDay: false,
        startTime: null,
        endTime: null,
        startMins: null,
        endMins: null,
        reason: `No working schedule is configured for ${practitionerName}.`,
      }
    }
    const matchedKey = keys.find((k) => String(k || '').trim().toLowerCase() === targetLower)
    if (matchedKey) {
      dayConfig = avail[matchedKey]
    }
  } else {
    return {
      hasSchedule: false,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `No working schedule is configured for ${practitionerName}.`,
    }
  }

  // Schedule exists for other days, but this weekday is omitted -> not scheduled to work
  if (!dayConfig || typeof dayConfig !== 'object') {
    return {
      hasSchedule: true,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `${practitionerName} does not have working hours scheduled on ${weekdayName}s.`,
    }
  }

  const explicitlyOff =
    dayConfig.available === false ||
    dayConfig.enabled === false ||
    dayConfig.isWorking === false ||
    dayConfig.isAvailable === false ||
    dayConfig.closed === true

  if (explicitlyOff) {
    return {
      hasSchedule: true,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `${practitionerName} is unavailable on ${weekdayName}s (Day Off).`,
    }
  }

  const rawStart = dayConfig.startTime || dayConfig.start || dayConfig.open
  const rawEnd = dayConfig.endTime || dayConfig.end || dayConfig.close
  const normStart = normalizeTimeTo24h(rawStart)
  const normEnd = normalizeTimeTo24h(rawEnd)
  const startMins = normStart ? timeToMinutes(normStart) : null
  const endMins = normEnd ? timeToMinutes(normEnd) : null

  if (startMins === null || endMins === null || endMins <= startMins) {
    return {
      hasSchedule: true,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `${practitionerName} has incomplete working hours configured for ${weekdayName}s.`,
    }
  }

  return {
    hasSchedule: true,
    isWorkingDay: true,
    startTime: normStart,
    endTime: normEnd,
    startMins,
    endMins,
    reason: null,
  }
}

/**
 * Intersects practitioner working hours with Branch.businessHours when configured.
 * Supports flat `{ startTime, endTime }` or per-day maps if present.
 */
const applyBranchBusinessHours = (daySchedule, branchBusinessHours, weekdayName, branchName = 'this clinic branch') => {
  if (!daySchedule?.isWorkingDay || !branchBusinessHours) {
    return daySchedule
  }

  let hours = branchBusinessHours
  if (typeof hours === 'string') {
    try {
      hours = JSON.parse(hours)
    } catch (_) {
      return daySchedule
    }
  }

  if (!hours || typeof hours !== 'object' || Array.isArray(hours)) {
    return daySchedule
  }

  // Check if per-day map or flat `{ startTime, endTime }`
  const dayKey = Object.keys(hours).find(
    (k) => String(k || '').trim().toLowerCase() === String(weekdayName || '').trim().toLowerCase()
  )
  const target = dayKey && typeof hours[dayKey] === 'object' ? hours[dayKey] : hours

  if (target.closed === true || target.available === false || target.enabled === false) {
    return {
      ...daySchedule,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `${branchName} is closed on ${weekdayName}s.`,
    }
  }

  const branchStart = normalizeTimeTo24h(target.startTime || target.start || target.open)
  const branchEnd = normalizeTimeTo24h(target.endTime || target.end || target.close)
  const branchStartMins = branchStart ? timeToMinutes(branchStart) : null
  const branchEndMins = branchEnd ? timeToMinutes(branchEnd) : null

  if (branchStartMins === null || branchEndMins === null || branchEndMins <= branchStartMins) {
    return daySchedule
  }

  const effectiveStart = Math.max(daySchedule.startMins, branchStartMins)
  const effectiveEnd = Math.min(daySchedule.endMins, branchEndMins)

  if (effectiveEnd <= effectiveStart) {
    return {
      ...daySchedule,
      isWorkingDay: false,
      startTime: null,
      endTime: null,
      startMins: null,
      endMins: null,
      reason: `No overlapping working hours between practitioner and ${branchName} on ${weekdayName}s.`,
    }
  }

  return {
    ...daySchedule,
    startMins: effectiveStart,
    endMins: effectiveEnd,
    startTime: minutesTo24h(effectiveStart),
    endTime: minutesTo24h(effectiveEnd),
  }
}

/**
 * Matches existing codebase convention (`appointmentTime.util.js`):
 * cancelled appointments do not occupy slots; all other active/scheduled statuses do.
 */
const isBlockingAppointmentStatus = (status) => {
  const norm = String(status || '').trim().toLowerCase()
  return norm !== 'cancelled' && norm !== 'canceled'
}

/**
 * Resolves the effective branch for a practitioner from clinic branches list.
 * Supports Practitioner.assignedBranches containing either Branch UUIDs or Branch names.
 */
const resolvePractitionerBranch = (practitioner, clinicBranches = [], requestedBranchId = null, requestedBranchName = null) => {
  const activeBranches = (clinicBranches || []).filter(
    (b) => !b.status || String(b.status).trim().toLowerCase() === 'active'
  )

  if (requestedBranchId) {
    const exact = activeBranches.find((b) => b.id === requestedBranchId)
    if (exact) return exact
  }

  if (requestedBranchName) {
    const targetName = String(requestedBranchName).trim().toLowerCase()
    const byName = activeBranches.find((b) => String(b.name || '').trim().toLowerCase() === targetName)
    if (byName) return byName
  }

  let assigned = practitioner?.assignedBranches
  if (typeof assigned === 'string') {
    try {
      assigned = JSON.parse(assigned)
    } catch (_) {
      assigned = []
    }
  }

  if (Array.isArray(assigned) && assigned.length > 0) {
    for (const entry of assigned) {
      const val = String(entry || '').trim()
      if (!val) continue
      const matchById = activeBranches.find((b) => b.id === val)
      if (matchById) return matchById
      const matchByName = activeBranches.find(
        (b) => String(b.name || '').trim().toLowerCase() === val.toLowerCase()
      )
      if (matchByName) return matchByName
    }
  }

  return activeBranches[0] || null
}

/**
 * Computes dynamic appointment slots for a practitioner on a given date using:
 * - Practitioner.availability JSON
 * - Branch.businessHours & Branch.timezone
 * - Service duration (ServiceItem.duration, fallback 30 min per Prisma schema default)
 * - Existing practitioner appointments & optional patient self-appointments on that date
 *
 * Slot step matches durationMinutes (driven strictly by existing ServiceItem.duration
 * configuration without inventing an unapproved custom slot interval).
 */
const computeAvailableSlots = ({
  practitioner,
  date,
  durationMinutes = 30,
  service = null,
  branch = null,
  existingAppointments = [],
  patientAppointments = [],
  excludeAppointmentId = null,
  now = new Date(),
}) => {
  const parsedDate = parseCalendarDate(date)
  if (!parsedDate) {
    const err = new Error(`Invalid date "${date}". Expected YYYY-MM-DD.`)
    err.statusCode = 400
    throw err
  }

  const safeDuration =
    Number.isFinite(Number(durationMinutes)) && Number(durationMinutes) > 0
      ? Math.round(Number(durationMinutes))
      : 30

  const { ianaTimezone, label: timezoneLabel } = resolveIanaTimezone(branch?.timezone)
  const pracName = practitioner?.name || 'This practitioner'

  const baseResult = {
    practitionerId: practitioner?.id || null,
    practitionerName: pracName,
    date: parsedDate.date,
    dayOfWeek: parsedDate.weekday,
    timezone: ianaTimezone,
    timezoneLabel,
    durationMinutes: safeDuration,
    serviceId: service?.id || null,
    serviceName: service?.name || null,
    branchId: branch?.id || null,
    branchName: branch?.name || null,
    isPastDate: false,
    isWorkingDay: false,
    workingHours: null,
    unavailableReason: null,
    slots: [],
    availableSlots: [],
    summary: {
      total: 0,
      available: 0,
      booked: 0,
      unavailable: 0,
    },
  }

  // 1. Reject past calendar dates in clinic/branch timezone
  if (isDateInPast(parsedDate.date, ianaTimezone, now)) {
    return {
      ...baseResult,
      isPastDate: true,
      unavailableReason: 'Past dates cannot be booked. Please select today or a future date.',
    }
  }

  // 2. Resolve practitioner working schedule for weekday (+ optional branch business hours)
  let daySchedule = extractDaySchedule(practitioner?.availability, parsedDate.weekday, pracName)
  daySchedule = applyBranchBusinessHours(
    daySchedule,
    branch?.businessHours,
    parsedDate.weekday,
    branch?.name || 'this clinic branch'
  )

  if (!daySchedule.isWorkingDay) {
    return {
      ...baseResult,
      isWorkingDay: false,
      unavailableReason: daySchedule.reason,
    }
  }

  // 3. Filter active conflicting appointments (excluding cancelled & excludeAppointmentId)
  const activePracAppts = (existingAppointments || []).filter(
    (appt) =>
      appt &&
      appt.id !== excludeAppointmentId &&
      isBlockingAppointmentStatus(appt.status) &&
      normalizeTimeTo24h(appt.startTime) !== null
  )

  const activePatientAppts = (patientAppointments || []).filter(
    (appt) =>
      appt &&
      appt.id !== excludeAppointmentId &&
      isBlockingAppointmentStatus(appt.status) &&
      normalizeTimeTo24h(appt.startTime) !== null
  )

  // 4. Generate slots across working window using service duration
  const slots = []
  let availableCount = 0
  let bookedCount = 0
  let unavailableCount = 0

  for (
    let cursor = daySchedule.startMins;
    cursor + safeDuration <= daySchedule.endMins;
    cursor += safeDuration
  ) {
    const slotStart = minutesTo24h(cursor)
    const slotEnd = minutesTo24h(cursor + safeDuration)
    const label = formatTime12h(slotStart)

    let available = true
    let status = 'available'
    let reason = null

    if (isSlotInPast(parsedDate.date, slotStart, ianaTimezone, now)) {
      available = false
      status = 'past'
      reason = 'Time has already passed'
      unavailableCount += 1
    } else if (
      activePracAppts.some((appt) => hasTimeOverlap(slotStart, slotEnd, appt.startTime, appt.endTime))
    ) {
      available = false
      status = 'booked'
      reason = 'Already booked'
      bookedCount += 1
    } else if (
      activePatientAppts.some((appt) => hasTimeOverlap(slotStart, slotEnd, appt.startTime, appt.endTime))
    ) {
      available = false
      status = 'patient_conflict'
      reason = 'You already have an appointment at this time'
      unavailableCount += 1
    } else {
      availableCount += 1
    }

    slots.push({
      startTime: slotStart,
      endTime: slotEnd,
      label,
      available,
      status,
      reason,
    })
  }

  const availableSlots = slots.filter((s) => s.available)
  let unavailableReason = null
  if (slots.length === 0) {
    unavailableReason = `No ${safeDuration}-minute slots fit within ${pracName}'s working hours (${daySchedule.startTime}–${daySchedule.endTime}).`
  } else if (availableSlots.length === 0) {
    unavailableReason = `All appointment slots for ${pracName} on ${parsedDate.date} are booked or unavailable.`
  }

  return {
    ...baseResult,
    isWorkingDay: true,
    workingHours: {
      startTime: daySchedule.startTime,
      endTime: daySchedule.endTime,
    },
    unavailableReason,
    slots,
    availableSlots,
    summary: {
      total: slots.length,
      available: availableCount,
      booked: bookedCount,
      unavailable: unavailableCount,
    },
  }
}

/**
 * Authoritative server-side booking/reschedule validator called before DB write.
 * Verifies date format, not in the past, practitioner working day, working hours
 * (+ branch business hours), and valid [startTime, endTime] range.
 */
const validateSlotForBooking = ({
  practitioner,
  date,
  startTime,
  durationMinutes = 30,
  explicitEndTime = null,
  branch = null,
  now = new Date(),
}) => {
  const parsedDate = parseCalendarDate(date)
  if (!parsedDate) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: false,
      message: `Invalid appointment date "${date}". Expected YYYY-MM-DD.`,
    }
  }

  const normStart = normalizeTimeTo24h(startTime)
  if (!normStart) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: false,
      message: `Invalid start time "${startTime}". Expected HH:mm or hh:mm AM/PM.`,
    }
  }

  const startMins = timeToMinutes(normStart)
  const safeDuration =
    Number.isFinite(Number(durationMinutes)) && Number(durationMinutes) > 0
      ? Math.round(Number(durationMinutes))
      : 30

  let endMins
  let normEnd
  if (explicitEndTime !== undefined && explicitEndTime !== null && String(explicitEndTime).trim() !== '') {
    normEnd = normalizeTimeTo24h(explicitEndTime)
    if (!normEnd) {
      return {
        valid: false,
        statusCode: 400,
        isUnavailable: false,
        message: `Invalid end time "${explicitEndTime}". Expected HH:mm or hh:mm AM/PM.`,
      }
    }
    endMins = timeToMinutes(normEnd)
  } else {
    endMins = startMins + safeDuration
    if (endMins >= 24 * 60) {
      return {
        valid: false,
        statusCode: 400,
        isUnavailable: true,
        message: 'Appointment end time cannot extend past midnight.',
      }
    }
    normEnd = minutesTo24h(endMins)
  }

  if (endMins <= startMins) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: false,
      message: 'End time must be after start time.',
    }
  }

  const { ianaTimezone, label: timezoneLabel } = resolveIanaTimezone(branch?.timezone)

  if (isDateInPast(parsedDate.date, ianaTimezone, now)) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: true,
      message: 'Cannot book an appointment on a past date. Please select today or a future date.',
    }
  }

  if (isSlotInPast(parsedDate.date, normStart, ianaTimezone, now)) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: true,
      message: `The selected time (${formatTime12h(normStart)} ${timezoneLabel}) has already passed. Please select a later slot.`,
    }
  }

  const pracName = practitioner?.name || 'This practitioner'
  let daySchedule = extractDaySchedule(practitioner?.availability, parsedDate.weekday, pracName)
  daySchedule = applyBranchBusinessHours(
    daySchedule,
    branch?.businessHours,
    parsedDate.weekday,
    branch?.name || 'this clinic branch'
  )

  if (!daySchedule.isWorkingDay) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: true,
      message: daySchedule.reason || `${pracName} is unavailable on ${parsedDate.weekday}s.`,
    }
  }

  if (startMins < daySchedule.startMins || endMins > daySchedule.endMins) {
    return {
      valid: false,
      statusCode: 400,
      isUnavailable: true,
      message: `Selected time (${formatTime12h(normStart)} – ${formatTime12h(normEnd)}) is outside ${pracName}'s working hours on ${parsedDate.weekday}s (${formatTime12h(daySchedule.startTime)} – ${formatTime12h(daySchedule.endTime)}).`,
    }
  }

  return {
    valid: true,
    date: parsedDate.date,
    weekday: parsedDate.weekday,
    startTime: normStart,
    endTime: normEnd,
    durationMinutes: endMins - startMins,
    timezone: ianaTimezone,
    timezoneLabel,
    workingHours: {
      startTime: daySchedule.startTime,
      endTime: daySchedule.endTime,
    },
  }
}

module.exports = {
  WEEKDAYS,
  parseCalendarDate,
  resolveIanaTimezone,
  getNowInTimezone,
  isDateInPast,
  isSlotInPast,
  formatTime12h,
  extractDaySchedule,
  applyBranchBusinessHours,
  isBlockingAppointmentStatus,
  resolvePractitionerBranch,
  computeAvailableSlots,
  validateSlotForBooking,
}
