import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {
  isPractitionerAvailable,
  isPractitionerScheduledOnDay,
  getPractitionerWorkingDaysSummary,
} from '../src/utils/availabilityHelper.js'

describe('availabilityHelper (MP-03 dynamic availability compatibility)', () => {
  it('supports array schedules with closed flags and 12-hour working hours', () => {
    const prac = {
      name: 'Dr. Array',
      availability: [
        { day: 'Monday', closed: false, startTime: '09:00 AM', endTime: '05:00 PM' },
        { day: 'Friday', closed: true, startTime: '09:00 AM', endTime: '05:00 PM' },
      ],
    }

    const monday = dayjs('2026-12-28')
    const friday = dayjs('2027-01-01')

    assert.equal(isPractitionerAvailable(prac, monday, 10, 0), true)
    assert.equal(isPractitionerAvailable(prac, monday, 17, 30), false)
    assert.equal(isPractitionerAvailable(prac, friday), false)

    assert.equal(isPractitionerScheduledOnDay(prac, monday), true)
    assert.equal(isPractitionerScheduledOnDay(prac, friday), false)
  })

  it('treats null or omitted weekdays strictly as unscheduled for patient booking', () => {
    const noSchedPrac = { name: 'Dr. Empty', availability: null }
    const partialPrac = {
      name: 'Dr. Reed',
      availability: {
        Monday: { available: true, startTime: '09:00', endTime: '17:00' },
        Wednesday: { available: true, startTime: '09:00', endTime: '17:00' },
      },
    }

    assert.equal(isPractitionerScheduledOnDay(noSchedPrac, dayjs('2026-12-28')), false)
    assert.equal(isPractitionerScheduledOnDay(partialPrac, dayjs('2026-12-28')), true) // Monday
    assert.equal(isPractitionerScheduledOnDay(partialPrac, dayjs('2026-12-29')), false) // Tuesday omitted

    const summary = getPractitionerWorkingDaysSummary(partialPrac)
    assert.equal(summary.hasSchedule, true)
    assert.equal(summary.label, 'Mon, Wed')

    const emptySummary = getPractitionerWorkingDaysSummary(noSchedPrac)
    assert.equal(emptySummary.hasSchedule, false)
  })
})
