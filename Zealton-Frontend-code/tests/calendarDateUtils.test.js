import test from 'node:test'
import assert from 'node:assert/strict'
import dayjs from 'dayjs'
import {
  getWeekStartDate,
  getTodayLocal,
  getVisibleCalendarDays,
  filterValidPractitionerIds,
} from '../src/utils/calendarDateUtils.js'

test('MP-02 Calendar Date Utils', async (t) => {
  await t.test('1. getTodayLocal returns actual local current date (not Monday)', () => {
    const today = getTodayLocal()
    const now = dayjs()
    assert.equal(today.format('YYYY-MM-DD'), now.format('YYYY-MM-DD'))
    assert.equal(today.hour(), 0)
    assert.equal(today.minute(), 0)
  })

  await t.test('2. getWeekStartDate handles Monday vs Sunday week start on Wednesday', () => {
    const wednesday = dayjs('2026-12-30') // Wednesday
    assert.equal(getWeekStartDate(wednesday, true).format('YYYY-MM-DD'), '2026-12-28') // Monday
    assert.equal(getWeekStartDate(wednesday, false).format('YYYY-MM-DD'), '2026-12-27') // Sunday
  })

  await t.test('3. getWeekStartDate handles Monday and Sunday correctly', () => {
    const monday = dayjs('2026-12-28') // Monday
    assert.equal(getWeekStartDate(monday, true).format('YYYY-MM-DD'), '2026-12-28')
    assert.equal(getWeekStartDate(monday, false).format('YYYY-MM-DD'), '2026-12-27')

    const sunday = dayjs('2026-12-27') // Sunday
    assert.equal(getWeekStartDate(sunday, true).format('YYYY-MM-DD'), '2026-12-21')
    assert.equal(getWeekStartDate(sunday, false).format('YYYY-MM-DD'), '2026-12-27')
  })

  await t.test('4. getWeekStartDate works across month and year boundaries', () => {
    const jan1 = dayjs('2027-01-01') // Friday
    assert.equal(getWeekStartDate(jan1, true).format('YYYY-MM-DD'), '2026-12-28')
    assert.equal(getWeekStartDate(jan1, false).format('YYYY-MM-DD'), '2026-12-27')
  })

  await t.test('5. getVisibleCalendarDays preserves anchor day and switches order on preference toggle', () => {
    const anchor = dayjs('2026-12-30') // Wednesday
    const monWeek = getVisibleCalendarDays(anchor, '7 Days', true)
    assert.equal(monWeek.length, 7)
    assert.equal(monWeek[0].format('dddd'), 'Monday')
    assert.equal(monWeek[6].format('dddd'), 'Sunday')
    assert.ok(monWeek.some((d) => d.format('YYYY-MM-DD') === '2026-12-30'))

    const sunWeek = getVisibleCalendarDays(anchor, '7 Days', false)
    assert.equal(sunWeek.length, 7)
    assert.equal(sunWeek[0].format('dddd'), 'Sunday')
    assert.equal(sunWeek[6].format('dddd'), 'Saturday')
    assert.ok(sunWeek.some((d) => d.format('YYYY-MM-DD') === '2026-12-30'))
  })

  await t.test('6. filterValidPractitionerIds rejects stale cross-clinic or deleted IDs', () => {
    const clinicPracs = [{ id: 'p1', name: 'Dr. One' }, { id: 'p2', name: 'Dr. Two' }]
    assert.deepEqual(filterValidPractitionerIds(['other-clinic-p9', 'p2'], clinicPracs), ['p2'])
    assert.deepEqual(filterValidPractitionerIds(['stale-1'], clinicPracs), [])
    assert.deepEqual(filterValidPractitionerIds(['p1'], []), [])
  })
})
