require('dotenv').config()
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const http = require('node:http')
const bcrypt = require('bcryptjs')
const app = require('../app')
const prisma = require('../config/db')
const { generateAccessToken, generateRefreshToken } = require('../utils/token')

const STAMP = Date.now()

const createSessionToken = async (user) => {
  const sessionId = crypto.randomUUID()
  const payload = { userId: user.id, email: user.email, role: user.role, sid: sessionId }
  const accessToken = generateAccessToken(payload)
  const refreshToken = generateRefreshToken(payload)
  await prisma.refreshToken.create({
    data: {
      id: sessionId,
      token: refreshToken,
      userId: user.id,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    },
  })
  return { accessToken, sessionId }
}

const requestJson = (baseUrl, method, path, body = null, token = null) =>
  new Promise((resolve, reject) => {
    const url = new URL(path, baseUrl)
    const data = body !== null ? JSON.stringify(body) : null
    const headers = {}
    if (data !== null) {
      headers['Content-Type'] = 'application/json'
      headers['Content-Length'] = Buffer.byteLength(data)
    }
    if (token) headers.Authorization = `Bearer ${token}`

    const req = http.request(url, { method, headers }, (res) => {
      let raw = ''
      res.on('data', (chunk) => {
        raw += chunk
      })
      res.on('end', () => {
        let json = null
        try {
          json = raw ? JSON.parse(raw) : null
        } catch (_) {
          json = null
        }
        resolve({ status: res.statusCode, json, raw })
      })
    })
    req.on('error', reject)
    if (data !== null) req.write(data)
    req.end()
  })

const nextWeekdayDate = (targetWeekdayIndex, minDaysAhead = 2) => {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + minDaysAhead)
  while (d.getUTCDay() !== targetWeekdayIndex) {
    d.setUTCDate(d.getUTCDate() + 1)
  }
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

async function run() {
  const track = {
    clinicIds: [],
    branchIds: [],
    userIds: [],
    practitionerIds: [],
    patientIds: [],
    serviceIds: [],
    appointmentIds: [],
  }

  let server
  let passed = 0
  const check = (cond, label) => {
    assert.ok(cond, `FAIL: ${label}`)
    passed += 1
    console.log(`  PASS: ${label}`)
  }

  try {
    server = http.createServer(app)
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const baseUrl = `http://127.0.0.1:${port}`

    const passwordHash = await bcrypt.hash(`TestPass-${STAMP}`, 10)

    // 1. Provision isolated Clinic A and Clinic B
    const clinicA = await prisma.clinic.create({
      data: { name: `MP03 Clinic A ${STAMP}`, email: `mp03-a-${STAMP}@test.local`, status: 'Active' },
    })
    const clinicB = await prisma.clinic.create({
      data: { name: `MP03 Clinic B ${STAMP}`, email: `mp03-b-${STAMP}@test.local`, status: 'Active' },
    })
    track.clinicIds.push(clinicA.id, clinicB.id)

    const branchA = await prisma.branch.create({
      data: {
        clinicId: clinicA.id,
        name: `MP03 Melbourne A ${STAMP}`,
        timezone: 'Australia/Melbourne',
        businessHours: { startTime: '09:00', endTime: '17:00' },
        status: 'Active',
      },
    })
    const branchB = await prisma.branch.create({
      data: {
        clinicId: clinicB.id,
        name: `MP03 Sydney B ${STAMP}`,
        timezone: 'Australia/Sydney',
        businessHours: { startTime: '09:00', endTime: '17:00' },
        status: 'Active',
      },
    })
    track.branchIds.push(branchA.id, branchB.id)

    // Practitioners in Clinic A:
    // - pracA1: Tue working 09:00-12:00, Wed OFF
    // - pracANoSched: availability null (must return NO fake slots)
    const pracA1 = await prisma.practitioner.create({
      data: {
        clinicId: clinicA.id,
        name: `Dr. MP03 Alpha ${STAMP}`,
        specialty: 'Physiotherapist',
        email: `prac-a1-${STAMP}@test.local`,
        status: 'Active',
        consultationFee: 150,
        assignedBranches: [branchA.id],
        availability: {
          Tuesday: { available: true, startTime: '09:00', endTime: '12:00' },
          Wednesday: { available: false, startTime: '09:00', endTime: '12:00' },
        },
      },
    })
    const pracANoSched = await prisma.practitioner.create({
      data: {
        clinicId: clinicA.id,
        name: `Dr. MP03 NoSched ${STAMP}`,
        specialty: 'Podiatrist',
        email: `prac-a-nosched-${STAMP}@test.local`,
        status: 'Active',
        consultationFee: 120,
        assignedBranches: [branchA.id],
        availability: null,
      },
    })
    const pracB1 = await prisma.practitioner.create({
      data: {
        clinicId: clinicB.id,
        name: `Dr. MP03 Beta ${STAMP}`,
        specialty: 'Chiropractor',
        email: `prac-b1-${STAMP}@test.local`,
        status: 'Active',
        consultationFee: 180,
        assignedBranches: [branchB.id],
        availability: {
          Tuesday: { available: true, startTime: '09:00', endTime: '17:00' },
        },
      },
    })
    track.practitionerIds.push(pracA1.id, pracANoSched.id, pracB1.id)

    // Services in Clinic A (30m and 45m) & Clinic B
    const svcA30 = await prisma.serviceItem.create({
      data: { clinicId: clinicA.id, name: `MP03 Physio 30m ${STAMP}`, duration: 30, price: 110, archived: false },
    })
    const svcA45 = await prisma.serviceItem.create({
      data: { clinicId: clinicA.id, name: `MP03 Review 45m ${STAMP}`, duration: 45, price: 165, archived: false },
    })
    const svcB30 = await prisma.serviceItem.create({
      data: { clinicId: clinicB.id, name: `MP03 Clinic B Service ${STAMP}`, duration: 30, price: 200, archived: false },
    })
    track.serviceIds.push(svcA30.id, svcA45.id, svcB30.id)

    // Users & Patients: Patient A1, Patient A2 (same clinic), Patient B1 (other clinic), Clinic Admin A, Sales user
    const [userPatA1, userPatA2, userPatB1, userAdminA, userSales] = await Promise.all([
      prisma.user.create({
        data: {
          email: `pat-a1-${STAMP}@test.local`,
          name: 'Patient A1',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `pat-a2-${STAMP}@test.local`,
          name: 'Patient A2',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `pat-b1-${STAMP}@test.local`,
          name: 'Patient B1',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicB.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `admin-a-${STAMP}@test.local`,
          name: 'Clinic Admin A',
          passwordHash,
          role: 'CLINIC_ADMIN',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `sales-${STAMP}@test.local`,
          name: 'Sales Rep',
          passwordHash,
          role: 'SALES_EXECUTIVE',
          status: 'ACTIVE',
        },
      }),
    ])
    track.userIds.push(userPatA1.id, userPatA2.id, userPatB1.id, userAdminA.id, userSales.id)

    const [patA1, patA2, patB1] = await Promise.all([
      prisma.patient.create({
        data: { clinicId: clinicA.id, userId: userPatA1.id, fullName: 'Patient A1', email: userPatA1.email, status: 'active' },
      }),
      prisma.patient.create({
        data: { clinicId: clinicA.id, userId: userPatA2.id, fullName: 'Patient A2', email: userPatA2.email, status: 'active' },
      }),
      prisma.patient.create({
        data: { clinicId: clinicB.id, userId: userPatB1.id, fullName: 'Patient B1', email: userPatB1.email, status: 'active' },
      }),
    ])
    track.patientIds.push(patA1.id, patA2.id, patB1.id)

    const tokA1 = (await createSessionToken(userPatA1)).accessToken
    const tokA2 = (await createSessionToken(userPatA2)).accessToken
    const tokB1 = (await createSessionToken(userPatB1)).accessToken
    const tokAdminA = (await createSessionToken(userAdminA)).accessToken
    const tokSales = (await createSessionToken(userSales)).accessToken

    const workingTuesday = nextWeekdayDate(2, 3) // Upcoming Tuesday
    const dayOffWednesday = nextWeekdayDate(3, 3) // Upcoming Wednesday
    const pastDate = '2025-01-15'

    console.log(`\nRunning MP-03 E2E & Concurrency Suite (Tue=${workingTuesday}, Wed=${dayOffWednesday})...`)

    // === SECURITY & AUTH ===
    const unauth = await requestJson(baseUrl, 'GET', '/api/patient/practitioners')
    check(unauth.status === 401, 'Unauthenticated request rejected with 401')

    const salesBlocked = await requestJson(baseUrl, 'GET', '/api/patient/practitioners', null, tokSales)
    check(salesBlocked.status === 403, 'Unauthorized role (SALES_EXECUTIVE) blocked with 403')

    // === MULTI-TENANT DISCOVERY ===
    const pracsRes = await requestJson(baseUrl, 'GET', '/api/patient/practitioners', null, tokA1)
    const pracIds = (pracsRes.json?.data || []).map((p) => p.id)
    check(
      pracsRes.status === 200 && pracIds.includes(pracA1.id) && !pracIds.includes(pracB1.id),
      'GET /api/patient/practitioners returns Clinic A practitioners only (no Clinic B leak)'
    )

    const svcsRes = await requestJson(baseUrl, 'GET', '/api/patient/services', null, tokA1)
    const svcIds = (svcsRes.json?.data || []).map((s) => s.id)
    check(
      svcsRes.status === 200 && svcIds.includes(svcA30.id) && !svcIds.includes(svcB30.id),
      'GET /api/patient/services returns Clinic A services only (no Clinic B leak)'
    )

    const branchesRes = await requestJson(baseUrl, 'GET', '/api/patient/branches', null, tokA1)
    const branchIds = (branchesRes.json?.data || []).map((b) => b.id)
    check(
      branchesRes.status === 200 && branchIds.includes(branchA.id) && !branchIds.includes(branchB.id),
      'GET /api/patient/branches returns Clinic A branches only'
    )

    // === DYNAMIC AVAILABILITY API ===
    const crossAvail = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracB1.id}/availability?date=${workingTuesday}`,
      null,
      tokA1
    )
    check(crossAvail.status === 403, 'Cross-clinic availability lookup blocked with 403')

    const avail30 = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${workingTuesday}&serviceId=${svcA30.id}`,
      null,
      tokA1
    )
    check(
      avail30.status === 200 &&
        avail30.json?.data?.isWorkingDay === true &&
        avail30.json?.data?.durationMinutes === 30 &&
        avail30.json?.data?.slots?.length === 6 &&
        avail30.json?.data?.availableSlots?.length === 6,
      '30-min service across 09:00–12:00 generates 6 real available slots'
    )

    const avail45 = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${workingTuesday}&serviceId=${svcA45.id}`,
      null,
      tokA1
    )
    check(
      avail45.status === 200 &&
        avail45.json?.data?.durationMinutes === 45 &&
        avail45.json?.data?.slots?.length === 4,
      '45-min service across 09:00–12:00 generates 4 real available slots'
    )

    const availDayOff = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${dayOffWednesday}`,
      null,
      tokA1
    )
    check(
      availDayOff.status === 200 &&
        availDayOff.json?.data?.isWorkingDay === false &&
        availDayOff.json?.data?.slots?.length === 0,
      'Non-working day returns isWorkingDay: false with 0 slots (no fake slots)'
    )

    const availNoSched = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracANoSched.id}/availability?date=${workingTuesday}`,
      null,
      tokA1
    )
    check(
      availNoSched.status === 200 &&
        availNoSched.json?.data?.isWorkingDay === false &&
        availNoSched.json?.data?.slots?.length === 0,
      'Practitioner with null schedule returns 0 slots (no fake slots)'
    )

    const availPast = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${pastDate}`,
      null,
      tokA1
    )
    check(
      availPast.status === 200 &&
        availPast.json?.data?.isPastDate === true &&
        availPast.json?.data?.slots?.length === 0,
      'Past date returns isPastDate: true and 0 slots'
    )

    // === BOOKING VALIDATION & SECURITY ===
    const bookPast = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracA1.id, serviceId: svcA30.id, date: pastDate, startTime: '09:00' },
      tokA1
    )
    check(bookPast.status === 400, 'Booking on past date rejected with 400')

    const bookDayOff = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracA1.id, serviceId: svcA30.id, date: dayOffWednesday, startTime: '09:00' },
      tokA1
    )
    check(bookDayOff.status === 400 && bookDayOff.json?.isUnavailable === true, 'Booking on day off rejected with 400')

    const bookOutsideHours = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '14:00' },
      tokA1
    )
    check(
      bookOutsideHours.status === 400 && bookOutsideHours.json?.isUnavailable === true,
      'Booking outside practitioner working hours (14:00 vs 09:00–12:00) rejected with 400'
    )

    const bookCrossPrac = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracB1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '09:00' },
      tokA1
    )
    check(bookCrossPrac.status === 403, 'Cross-clinic practitioner booking rejected with 403')

    const bookCrossBranch = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracA1.id, branchId: branchB.id, serviceId: svcA30.id, date: workingTuesday, startTime: '09:00' },
      tokA1
    )
    check(bookCrossBranch.status === 403, 'Cross-clinic branchId manipulation rejected with 403')

    // === VALID BOOKING + LIVE AVAILABILITY UPDATE + CONFLICT ===
    const bookOk = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      {
        practitionerId: pracA1.id,
        branchId: branchA.id,
        serviceId: svcA30.id,
        date: workingTuesday,
        startTime: '09:30',
        notes: 'MP-03 test booking',
      },
      tokA1
    )
    const appt1 = bookOk.json?.data
    if (appt1?.id) track.appointmentIds.push(appt1.id)
    check(
      bookOk.status === 200 &&
        appt1?.id &&
        appt1.branchId === branchA.id &&
        appt1.branchName === branchA.name &&
        appt1.startTime === '09:30' &&
        appt1.endTime === '10:00' &&
        appt1.fee === 110,
      'Valid slot booking succeeds and persists branchId, branchName, startTime, endTime, fee'
    )

    const availAfterBook = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${workingTuesday}&serviceId=${svcA30.id}`,
      null,
      tokA2
    )
    const slot0930 = (availAfterBook.json?.data?.slots || []).find((s) => s.startTime === '09:30')
    check(
      slot0930 &&
        slot0930.available === false &&
        slot0930.status === 'booked' &&
        !JSON.stringify(availAfterBook.json).includes('Patient A1'),
      'Booked 09:30 slot immediately shows as booked for Patient A2 without leaking Patient A1 PII'
    )

    const bookDup = await requestJson(
      baseUrl,
      'POST',
      '/api/patient/appointments',
      { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '09:30' },
      tokA2
    )
    check(bookDup.status === 409, 'Booking already-taken 09:30 slot blocked with 409 Conflict')

    // === CONCURRENT DOUBLE-BOOKING PROTECTION TEST (6 simultaneous requests for 10:30) ===
    const concurrentReqs = [
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA1),
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA2),
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA1),
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA2),
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA1),
      requestJson(baseUrl, 'POST', '/api/patient/appointments', { practitionerId: pracA1.id, serviceId: svcA30.id, date: workingTuesday, startTime: '10:30' }, tokA2),
    ]
    const concurrentRes = await Promise.all(concurrentReqs)
    const successes = concurrentRes.filter((r) => r.status === 200)
    const conflicts = concurrentRes.filter((r) => r.status === 409)
    successes.forEach((s) => {
      if (s.json?.data?.id) track.appointmentIds.push(s.json.data.id)
    })
    const dbRowsAt1030 = await prisma.appointment.count({
      where: { practitionerId: pracA1.id, date: workingTuesday, startTime: '10:30', status: { not: 'Cancelled' } },
    })
    check(
      successes.length === 1 && conflicts.length === 5 && dbRowsAt1030 === 1,
      `6-way concurrent booking for 10:30 produced exactly 1 success, 5 conflicts (409), and 1 DB row`
    )

    // === RESCHEDULE, CANCEL & REGRESSION ===
    const crossResched = await requestJson(
      baseUrl,
      'PUT',
      `/api/patient/appointments/${appt1.id}/reschedule`,
      { date: workingTuesday, startTime: '11:00' },
      tokB1
    )
    check(crossResched.status === 403, 'Cross-patient reschedule blocked with 403')

    const conflictResched = await requestJson(
      baseUrl,
      'PUT',
      `/api/patient/appointments/${appt1.id}/reschedule`,
      { date: workingTuesday, startTime: '10:30' },
      tokA1
    )
    check(conflictResched.status === 409, 'Rescheduling onto occupied 10:30 slot blocked with 409')

    const validResched = await requestJson(
      baseUrl,
      'PUT',
      `/api/patient/appointments/${appt1.id}/reschedule`,
      { date: workingTuesday, startTime: '11:00', notes: 'Moved to 11:00' },
      tokA1
    )
    check(
      validResched.status === 200 && validResched.json?.data?.startTime === '11:00',
      'Rescheduling to open 11:00 slot succeeds'
    )

    // Clinic Admin regression: sees the booked appointment in Clinic A
    const adminAppts = await requestJson(baseUrl, 'GET', `/api/clinic-admin/appointments?date=${workingTuesday}`, null, tokAdminA)
    check(
      adminAppts.status === 200 && (adminAppts.json?.data || []).some((a) => a.id === appt1.id),
      'Regression: Clinic Admin sees patient-booked appointment on clinic schedule'
    )

    // Cancel re-opens slot
    const crossCancel = await requestJson(baseUrl, 'PUT', `/api/patient/appointments/${appt1.id}/cancel`, null, tokB1)
    check(crossCancel.status === 403, 'Cross-patient cancel blocked with 403')

    const cancelOk = await requestJson(baseUrl, 'PUT', `/api/patient/appointments/${appt1.id}/cancel`, null, tokA1)
    check(cancelOk.status === 200 && cancelOk.json?.data?.status === 'Cancelled', 'Patient cancel succeeds')

    const availAfterCancel = await requestJson(
      baseUrl,
      'GET',
      `/api/patient/practitioners/${pracA1.id}/availability?date=${workingTuesday}&serviceId=${svcA30.id}`,
      null,
      tokA2
    )
    const slot1100 = (availAfterCancel.json?.data?.slots || []).find((s) => s.startTime === '11:00')
    check(slot1100 && slot1100.available === true, 'Cancelled 11:00 slot immediately re-opens as available')

    console.log(`\nALL ${passed} MP-03 E2E & CONCURRENCY ASSERTIONS PASSED!`)
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve))
    }
    // Clean up ONLY temporary test records created by this test run
    if (track.clinicIds.length > 0) {
      await prisma.notification.deleteMany({ where: { clinicId: { in: track.clinicIds } } }).catch(() => null)
    }
    if (track.appointmentIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { id: { in: track.appointmentIds } } }).catch(() => null)
    }
    if (track.clinicIds.length > 0) {
      await prisma.appointment.deleteMany({ where: { clinicId: { in: track.clinicIds } } }).catch(() => null)
    }
    if (track.serviceIds.length > 0) {
      await prisma.serviceItem.deleteMany({ where: { id: { in: track.serviceIds } } }).catch(() => null)
    }
    if (track.patientIds.length > 0) {
      await prisma.patient.deleteMany({ where: { id: { in: track.patientIds } } }).catch(() => null)
    }
    if (track.practitionerIds.length > 0) {
      await prisma.practitioner.deleteMany({ where: { id: { in: track.practitionerIds } } }).catch(() => null)
    }
    if (track.branchIds.length > 0) {
      await prisma.branch.deleteMany({ where: { id: { in: track.branchIds } } }).catch(() => null)
    }
    if (track.userIds.length > 0) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: track.userIds } } }).catch(() => null)
      await prisma.user.deleteMany({ where: { id: { in: track.userIds } } }).catch(() => null)
    }
    if (track.clinicIds.length > 0) {
      await prisma.clinic.deleteMany({ where: { id: { in: track.clinicIds } } }).catch(() => null)
    }
    await prisma.$disconnect()
  }
}

run().catch((err) => {
  console.error('MP-03 E2E Test Failed:', err)
  process.exit(1)
})
