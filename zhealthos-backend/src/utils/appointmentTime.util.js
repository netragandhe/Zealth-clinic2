/**
 * Shared appointment time normalization & overlap-checking helper.
 * Standard storage format: 24-hour "HH:mm" (e.g., "09:00", "14:30").
 */

const normalizeTimeTo24h = (value) => {
  if (value === undefined || value === null) return null
  const raw = String(value).trim()
  if (!raw) return null

  // Match 12-hour format: "10:00 AM", "10:00AM", "9:05 pm", etc.
  const ampmMatch = raw.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (ampmMatch) {
    let hour = parseInt(ampmMatch[1], 10)
    const minute = parseInt(ampmMatch[2], 10)
    const period = ampmMatch[3].toUpperCase()

    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) {
      return null
    }
    if (period === 'AM') {
      if (hour === 12) hour = 0
    } else {
      if (hour !== 12) hour += 12
    }
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }

  // Match 24-hour format: "09:00", "9:00", "14:30", "23:59" (also tolerate "09:00:00")
  const match24 = raw.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (match24) {
    const hour = parseInt(match24[1], 10)
    const minute = parseInt(match24[2], 10)
    const second = match24[3] !== undefined ? parseInt(match24[3], 10) : 0
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) {
      return null
    }
    return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
  }

  return null
}

const requireValidTime24h = (value, fieldLabel = 'time') => {
  const normalized = normalizeTimeTo24h(value)
  if (!normalized) {
    const err = new Error(`Invalid ${fieldLabel}: "${value}". Expected 24-hour HH:mm or 12-hour hh:mm AM/PM.`)
    err.statusCode = 400
    throw err
  }
  return normalized
}

const timeToMinutes = (value) => {
  const hhmm = normalizeTimeTo24h(value)
  if (!hhmm) return null
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const minutesTo24h = (totalMinutes) => {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

const addMinutesToTime = (value, minutesToAdd = 60) => {
  const startMins = timeToMinutes(value)
  if (startMins === null) return null
  return minutesTo24h(startMins + minutesToAdd)
}

const hasTimeOverlap = (startA, endA, startB, endB) => {
  const sA = timeToMinutes(startA)
  const eA = timeToMinutes(endA)
  const sB = timeToMinutes(startB)
  let eB = timeToMinutes(endB)
  if (sA === null || eA === null || sB === null) return false
  if (eB === null || eB <= sB) {
    eB = Math.min(24 * 60, sB + 60)
  }
  return sA < eB && eA > sB
}

const findOverlappingAppointment = async ({
  prismaClient,
  clinicId,
  practitionerId,
  practitionerName,
  date,
  startTime,
  endTime,
  excludeId,
}) => {
  if (!date || (!practitionerId && !practitionerName)) return null
  const normStart = normalizeTimeTo24h(startTime)
  const normEnd = normalizeTimeTo24h(endTime) || addMinutesToTime(normStart, 60)
  if (!normStart || !normEnd) return null

  const pracConditions = []
  if (practitionerId) pracConditions.push({ practitionerId })
  if (practitionerName) pracConditions.push({ practitionerName })

  const where = {
    date,
    ...(clinicId ? { clinicId } : {}),
    ...(excludeId ? { id: { not: excludeId } } : {}),
    ...(pracConditions.length === 1 ? pracConditions[0] : { OR: pracConditions }),
  }

  const candidates = await prismaClient.appointment.findMany({
    where,
    select: {
      id: true,
      patientName: true,
      practitionerId: true,
      practitionerName: true,
      date: true,
      startTime: true,
      endTime: true,
      status: true,
    },
  })

  for (const appt of candidates) {
    if (excludeId && appt.id === excludeId) continue
    if (String(appt.status || '').trim().toLowerCase() === 'cancelled') continue
    if (hasTimeOverlap(normStart, normEnd, appt.startTime, appt.endTime)) {
      return appt
    }
  }

  return null
}

module.exports = {
  normalizeTimeTo24h,
  requireValidTime24h,
  timeToMinutes,
  minutesTo24h,
  addMinutesToTime,
  hasTimeOverlap,
  findOverlappingAppointment,
}
