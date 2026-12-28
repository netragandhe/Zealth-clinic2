const assert = require('node:assert/strict')
const { test } = require('node:test')

const {
  parseCalendarDate,
  resolveIanaTimezone,
  extractDaySchedule,
  applyBranchBusinessHours,
  computeAvailableSlots,
  validateSlotForBooking,
} = require('../utils/slotAvailability.util')

test('parseCalendarDate validates real calendar dates and rejects invalid ones', () => {
  const valid = parseCalendarDate('2026-12-29')
  assert.equal(valid.date, '2026-12-29')
  assert.equal(valid.weekday, 'Tuesday')

  assert.equal(parseCalendarDate('2026-02-30'), null)
  assert.equal(parseCalendarDate('not-a-date'), null)
  assert.equal(parseCalendarDate(''), null)
})

test('resolveIanaTimezone normalizes Australian aliases and descriptive strings', () => {
  assert.equal(resolveIanaTimezone('AEDT').ianaTimezone, 'Australia/Melbourne')
  assert.equal(resolveIanaTimezone('AEST (Sydney/Brisbane/Melbourne Standard)').ianaTimezone, 'Australia/Sydney')
  assert.equal(resolveIanaTimezone('AWST').ianaTimezone, 'Australia/Perth')
  assert.equal(resolveIanaTimezone('Australia/Brisbane').ianaTimezone, 'Australia/Brisbane')
  assert.equal(resolveIanaTimezone(null).ianaTimezone, 'Australia/Melbourne')
})

test('extractDaySchedule handles null, partial maps, explicit days off, and array closed/12h formats', () => {
  // Null schedule must NOT fabricate working hours
  const noSched = extractDaySchedule(null, 'Monday', 'Dr. Test')
  assert.equal(noSched.isWorkingDay, false)
  assert.match(noSched.reason, /No working schedule/)

  // Partial map (e.g., Mon & Wed only) -> Tuesday must be non-working
  const partialMap = {
    Monday: { available: true, startTime: '09:00', endTime: '17:00' },
    Wednesday: { available: true, startTime: '10:00', endTime: '14:00' },
  }
  const tue = extractDaySchedule(partialMap, 'Tuesday', 'Dr. Reed')
  assert.equal(tue.isWorkingDay, false)
  const wed = extractDaySchedule(partialMap, 'Wednesday', 'Dr. Reed')
  assert.equal(wed.isWorkingDay, true)
  assert.equal(wed.startTime, '10:00')
  assert.equal(wed.endTime, '14:00')

  // Array format with `closed` flag and 12-hour strings
  const arrayAvail = [
    { day: 'Monday', closed: false, startTime: '09:00 AM', endTime: '05:00 PM' },
    { day: 'Friday', closed: true, startTime: '09:00 AM', endTime: '05:00 PM' },
  ]
  const monArr = extractDaySchedule(arrayAvail, 'Monday', 'Dr. Array')
  assert.equal(monArr.isWorkingDay, true)
  assert.equal(monArr.startTime, '09:00')
  assert.equal(monArr.endTime, '17:00')

  const friArr = extractDaySchedule(arrayAvail, 'Friday', 'Dr. Array')
  assert.equal(friArr.isWorkingDay, false)
})

test('applyBranchBusinessHours intersects practitioner window with branch business hours', () => {
  const pracDay = extractDaySchedule(
    { Tuesday: { available: true, startTime: '08:00', endTime: '18:00' } },
    'Tuesday',
    'Dr. Test'
  )
  const intersected = applyBranchBusinessHours(
    pracDay,
    { startTime: '09:00 AM', endTime: '05:00 PM' },
    'Tuesday',
    'Main Branch'
  )
  assert.equal(intersected.isWorkingDay, true)
  assert.equal(intersected.startTime, '09:00')
  assert.equal(intersected.endTime, '17:00')
})

test('computeAvailableSlots excludes booked overlaps, ignores cancelled, and supports excludeAppointmentId', () => {
  const practitioner = {
    id: 'prac-1',
    name: 'Dr. Sarah',
    availability: {
      Tuesday: { available: true, startTime: '09:00', endTime: '12:00' },
    },
  }
  const branch = { id: 'br-1', name: 'Sydney', timezone: 'AEDT', businessHours: { startTime: '09:00', endTime: '17:00' } }
  const existingAppointments = [
    // Active 45-min appointment: should block BOTH 10:00-10:30 AND 10:30-11:00
    { id: 'appt-booked', startTime: '10:00', endTime: '10:45', status: 'Confirmed' },
    // Cancelled appointment: must NOT block 09:30-10:00
    { id: 'appt-cancelled', startTime: '09:30', endTime: '10:00', status: 'Cancelled' },
  ]
  const patientAppointments = [
    // Patient's own appointment with another doctor at 11:30
    { id: 'appt-self', startTime: '11:30', endTime: '12:00', status: 'Upcoming' },
  ]

  // Fixed "now" = 2026-12-28T00:00:00Z (before 2026-12-29)
  const fixedNow = new Date('2026-12-28T00:00:00Z')
  const result = computeAvailableSlots({
    practitioner,
    date: '2026-12-29',
    durationMinutes: 30,
    branch,
    existingAppointments,
    patientAppointments,
    now: fixedNow,
  })

  assert.equal(result.isWorkingDay, true)
  assert.equal(result.slots.length, 6) // 09:00, 09:30, 10:00, 10:30, 11:00, 11:30

  const byTime = Object.fromEntries(result.slots.map((s) => [s.startTime, s]))
  assert.equal(byTime['09:00'].available, true)
  assert.equal(byTime['09:30'].available, true) // Cancelled appointment ignored
  assert.equal(byTime['10:00'].available, false)
  assert.equal(byTime['10:00'].status, 'booked')
  assert.equal(byTime['10:30'].available, false) // Overlap with 10:00-10:45!
  assert.equal(byTime['10:30'].status, 'booked')
  assert.equal(byTime['11:00'].available, true)
  assert.equal(byTime['11:30'].available, false)
  assert.equal(byTime['11:30'].status, 'patient_conflict')

  // Rescheduling appt-booked excludes itself so 10:00 & 10:30 become selectable
  const reschedResult = computeAvailableSlots({
    practitioner,
    date: '2026-12-29',
    durationMinutes: 30,
    branch,
    existingAppointments,
    patientAppointments,
    excludeAppointmentId: 'appt-booked',
    now: fixedNow,
  })
  const reschedByTime = Object.fromEntries(reschedResult.slots.map((s) => [s.startTime, s]))
  assert.equal(reschedByTime['10:00'].available, true)
  assert.equal(reschedByTime['10:30'].available, true)
})

test('computeAvailableSlots rejects past dates and marks already-passed slots on today in branch timezone', () => {
  const practitioner = {
    id: 'prac-1',
    name: 'Dr. Sarah',
    availability: {
      Tuesday: { available: true, startTime: '09:00', endTime: '12:00' },
    },
  }
  const branch = { id: 'br-1', name: 'Melbourne', timezone: 'Australia/Melbourne' }

  // 2026-12-29 10:15 AEDT (UTC+11) = 2026-12-28T23:15:00Z
  const nowAedt1015 = new Date('2026-12-28T23:15:00Z')

  // Past date (Dec 28 in Melbourne)
  const pastDateRes = computeAvailableSlots({
    practitioner,
    date: '2026-12-28',
    durationMinutes: 30,
    branch,
    now: nowAedt1015,
  })
  assert.equal(pastDateRes.isPastDate, true)
  assert.equal(pastDateRes.slots.length, 0)

  // Today (Dec 29 in Melbourne at 10:15): 09:00, 09:30, 10:00 should be past; 10:30, 11:00, 11:30 available
  const todayRes = computeAvailableSlots({
    practitioner,
    date: '2026-12-29',
    durationMinutes: 30,
    branch,
    now: nowAedt1015,
  })
  const byTime = Object.fromEntries(todayRes.slots.map((s) => [s.startTime, s]))
  assert.equal(byTime['09:00'].status, 'past')
  assert.equal(byTime['09:30'].status, 'past')
  assert.equal(byTime['10:00'].status, 'past')
  assert.equal(byTime['10:30'].available, true)
  assert.equal(byTime['11:00'].available, true)
  assert.equal(byTime['11:30'].available, true)
})

test('validateSlotForBooking enforces working hours, non-working days, and past times', () => {
  const practitioner = {
    id: 'prac-1',
    name: 'Dr. Sarah',
    availability: {
      Tuesday: { available: true, startTime: '09:00', endTime: '17:00' },
      Wednesday: { available: false, startTime: '09:00', endTime: '17:00' },
    },
  }
  const branch = { id: 'br-1', name: 'Melbourne', timezone: 'Australia/Melbourne' }
  const fixedNow = new Date('2026-12-28T00:00:00Z')

  // Valid slot
  const ok = validateSlotForBooking({
    practitioner,
    date: '2026-12-29',
    startTime: '16:30',
    durationMinutes: 30,
    branch,
    now: fixedNow,
  })
  assert.equal(ok.valid, true)
  assert.equal(ok.startTime, '16:30')
  assert.equal(ok.endTime, '17:00')

  // Exceeds end of working hours (16:45 + 30m = 17:15 > 17:00)
  const late = validateSlotForBooking({
    practitioner,
    date: '2026-12-29',
    startTime: '16:45',
    durationMinutes: 30,
    branch,
    now: fixedNow,
  })
  assert.equal(late.valid, false)
  assert.equal(late.isUnavailable, true)

  // Before working hours (08:30 < 09:00)
  const early = validateSlotForBooking({
    practitioner,
    date: '2026-12-29',
    startTime: '08:30',
    durationMinutes: 30,
    branch,
    now: fixedNow,
  })
  assert.equal(early.valid, false)

  // Day off (Wednesday)
  const dayOff = validateSlotForBooking({
    practitioner,
    date: '2026-12-30',
    startTime: '10:00',
    durationMinutes: 30,
    branch,
    now: fixedNow,
  })
  assert.equal(dayOff.valid, false)
  assert.equal(dayOff.isUnavailable, true)

  // Past date
  const past = validateSlotForBooking({
    practitioner,
    date: '2026-12-20',
    startTime: '10:00',
    durationMinutes: 30,
    branch,
    now: fixedNow,
  })
  assert.equal(past.valid, false)
})
