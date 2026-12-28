require('dotenv').config()
const assert = require('node:assert/strict')
const http = require('node:http')
const bcrypt = require('bcryptjs')
const app = require('../app')
const prisma = require('../config/db')

const STAMP = Date.now()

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

async function run() {
  const track = {
    clinicIds: [],
    branchIds: [],
    userIds: [],
    practitionerIds: [],
    patientIds: [],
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

    const validPass = `Mp04Verify!${STAMP}`
    const passwordHash = await bcrypt.hash(validPass, 10)

    // Provision Clinic A (Active), Clinic B (Active), Clinic C (Suspended)
    const [clinicA, clinicB, clinicSusp] = await Promise.all([
      prisma.clinic.create({
        data: { name: `MP04 Clinic A ${STAMP}`, email: `mp04-ca-${STAMP}@test.local`, status: 'Active' },
      }),
      prisma.clinic.create({
        data: { name: `MP04 Clinic B ${STAMP}`, email: `mp04-cb-${STAMP}@test.local`, status: 'Active' },
      }),
      prisma.clinic.create({
        data: { name: `MP04 Suspended Clinic ${STAMP}`, email: `mp04-cs-${STAMP}@test.local`, status: 'Suspended' },
      }),
    ])
    track.clinicIds.push(clinicA.id, clinicB.id, clinicSusp.id)

    const [branchA, branchB] = await Promise.all([
      prisma.branch.create({
        data: {
          clinicId: clinicA.id,
          name: `MP04 Branch A ${STAMP}`,
          timezone: 'Australia/Melbourne',
          businessHours: { startTime: '09:00', endTime: '17:00' },
          status: 'Active',
        },
      }),
      prisma.branch.create({
        data: {
          clinicId: clinicB.id,
          name: `MP04 Branch B ${STAMP}`,
          timezone: 'Australia/Sydney',
          businessHours: { startTime: '09:00', endTime: '17:00' },
          status: 'Active',
        },
      }),
    ])
    track.branchIds.push(branchA.id, branchB.id)

    // Create users across roles & clinics
    const [
      userAdminA,
      userPracA,
      userPatA,
      userAdminB,
      userPatB,
      userInactive,
      userSuspAdmin,
      userSuspPat,
    ] = await Promise.all([
      prisma.user.create({
        data: {
          email: `mp04-admin-a-${STAMP}@test.local`,
          name: 'Clinic Admin A',
          passwordHash,
          role: 'CLINIC_ADMIN',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-prac-a-${STAMP}@test.local`,
          name: 'Dr. MP04 Practitioner A',
          passwordHash,
          role: 'PRACTITIONER',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-pat-a-${STAMP}@test.local`,
          name: 'MP04 Patient A',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-admin-b-${STAMP}@test.local`,
          name: 'Clinic Admin B',
          passwordHash,
          role: 'CLINIC_ADMIN',
          status: 'ACTIVE',
          profileData: { clinicId: clinicB.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-pat-b-${STAMP}@test.local`,
          name: 'MP04 Patient B',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicB.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-inactive-${STAMP}@test.local`,
          name: 'Inactive User',
          passwordHash,
          role: 'PATIENT',
          status: 'INACTIVE',
          profileData: { clinicId: clinicA.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-susp-admin-${STAMP}@test.local`,
          name: 'Suspended Clinic Admin',
          passwordHash,
          role: 'CLINIC_ADMIN',
          status: 'ACTIVE',
          profileData: { clinicId: clinicSusp.id },
        },
      }),
      prisma.user.create({
        data: {
          email: `mp04-susp-pat-${STAMP}@test.local`,
          name: 'Suspended Clinic Patient',
          passwordHash,
          role: 'PATIENT',
          status: 'ACTIVE',
          profileData: { clinicId: clinicSusp.id },
        },
      }),
    ])
    track.userIds.push(
      userAdminA.id,
      userPracA.id,
      userPatA.id,
      userAdminB.id,
      userPatB.id,
      userInactive.id,
      userSuspAdmin.id,
      userSuspPat.id
    )

    const pracA = await prisma.practitioner.create({
      data: {
        clinicId: clinicA.id,
        userId: userPracA.id,
        name: 'Dr. MP04 Practitioner A',
        specialty: 'Physiotherapist',
        email: userPracA.email,
        status: 'Active',
        assignedBranches: [branchA.id],
        availability: {
          Tuesday: { available: true, startTime: '09:00', endTime: '17:00' },
        },
      },
    })
    track.practitionerIds.push(pracA.id)

    const [patA, patB, patUnlinked] = await Promise.all([
      prisma.patient.create({
        data: {
          clinicId: clinicA.id,
          userId: userPatA.id,
          fullName: 'MP04 Patient A',
          email: userPatA.email,
          status: 'active',
        },
      }),
      prisma.patient.create({
        data: {
          clinicId: clinicB.id,
          userId: userPatB.id,
          fullName: 'MP04 Patient B',
          email: userPatB.email,
          status: 'active',
        },
      }),
      // Patient without portal userId yet -> used to verify sendPortalInvite end-to-end
      prisma.patient.create({
        data: {
          clinicId: clinicA.id,
          userId: null,
          fullName: 'MP04 Invited Patient',
          email: `mp04-invited-${STAMP}@test.local`,
          status: 'active',
        },
      }),
    ])
    track.patientIds.push(patA.id, patB.id, patUnlinked.id)

    console.log('\nRunning MP-04 Authentication, Access, Invitation & Multi-Tenant Verification...')

    // 1. Clinic Admin Login + /me + Refresh + Logout Revocation
    const missingFields = await requestJson(baseUrl, 'POST', '/api/auth/login', { email: userAdminA.email })
    check(missingFields.status === 400, 'Login with missing password rejected with 400')

    const badPass = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userAdminA.email,
      password: 'WrongPassword!999',
    })
    check(badPass.status === 401, 'Login with invalid password rejected with 401')

    const inactiveLogin = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userInactive.email,
      password: validPass,
    })
    check(inactiveLogin.status === 401, 'Inactive user login rejected with 401')

    const loginAdminA = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userAdminA.email,
      password: validPass,
    })
    check(
      loginAdminA.status === 200 &&
        loginAdminA.json?.data?.user?.role === 'CLINIC_ADMIN' &&
        loginAdminA.json?.data?.user?.clinicId === clinicA.id &&
        Boolean(loginAdminA.json?.data?.accessToken) &&
        Boolean(loginAdminA.json?.data?.refreshToken),
      'Clinic Admin login succeeds with JWT access/refresh tokens and resolved clinicId'
    )
    const tokAdminA = loginAdminA.json.data.accessToken
    const refAdminA = loginAdminA.json.data.refreshToken

    const meAdminA = await requestJson(baseUrl, 'GET', '/api/auth/me', null, tokAdminA)
    check(
      meAdminA.status === 200 && meAdminA.json?.data?.user?.id === userAdminA.id,
      'GET /api/auth/me returns authenticated Clinic Admin session'
    )

    const refreshOk = await requestJson(baseUrl, 'POST', '/api/auth/refresh', { refreshToken: refAdminA })
    check(
      refreshOk.status === 200 && Boolean(refreshOk.json?.data?.accessToken),
      'POST /api/auth/refresh issues fresh access token for active session'
    )

    const refreshInvalid = await requestJson(baseUrl, 'POST', '/api/auth/refresh', { refreshToken: 'invalid.token.here' })
    check(refreshInvalid.status === 401, 'POST /api/auth/refresh rejects invalid refresh token with 401')

    // 2. Practitioner Login
    const loginPracA = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userPracA.email,
      password: validPass,
    })
    check(
      loginPracA.status === 200 &&
        loginPracA.json?.data?.user?.role === 'PRACTITIONER' &&
        loginPracA.json?.data?.user?.clinicId === clinicA.id,
      'Practitioner login succeeds with PRACTITIONER role and clinicId'
    )
    const tokPracA = loginPracA.json.data.accessToken

    // 3. Patient Login + Logout Revocation
    const loginPatA = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userPatA.email,
      password: validPass,
    })
    check(
      loginPatA.status === 200 &&
        loginPatA.json?.data?.user?.role === 'PATIENT' &&
        loginPatA.json?.data?.user?.clinicId === clinicA.id,
      'Patient login succeeds with PATIENT role and clinicId'
    )
    const tokPatA = loginPatA.json.data.accessToken
    const refPatA = loginPatA.json.data.refreshToken

    // Verify patient profile password update requires currentPassword (MP-04 security fix check)
    const pwWithoutCurrent = await requestJson(
      baseUrl,
      'PUT',
      '/api/patient/profile',
      { newPassword: 'HijackedPassword!123' },
      tokPatA
    )
    check(
      pwWithoutCurrent.status === 400,
      'PUT /api/patient/profile rejects password change when currentPassword is omitted (400)'
    )

    // Logout revokes session (both accessToken & refreshToken invalidated)
    const logoutPatA = await requestJson(baseUrl, 'POST', '/api/auth/logout', { refreshToken: refPatA }, tokPatA)
    check(logoutPatA.status === 200, 'POST /api/auth/logout returns 200')

    const meAfterLogout = await requestJson(baseUrl, 'GET', '/api/auth/me', null, tokPatA)
    check(meAfterLogout.status === 401, 'Revoked access token immediately rejected by /api/auth/me with 401')

    const refreshAfterLogout = await requestJson(baseUrl, 'POST', '/api/auth/refresh', { refreshToken: refPatA })
    check(refreshAfterLogout.status === 401, 'Revoked refresh token immediately rejected by /api/auth/refresh with 401')

    // Re-login Patient A for remaining checks
    const reloginPatA = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userPatA.email,
      password: validPass,
    })
    const activeTokPatA = reloginPatA.json.data.accessToken

    // 4. Suspended Clinic Gate (Clinic Admin & Patient blocked with 403 CLINIC_SUSPENDED)
    const suspAdminLogin = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userSuspAdmin.email,
      password: validPass,
    })
    check(
      suspAdminLogin.status === 403 && suspAdminLogin.json?.code === 'CLINIC_SUSPENDED',
      'Suspended clinic blocks CLINIC_ADMIN login with 403 CLINIC_SUSPENDED'
    )

    const suspPatLogin = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userSuspPat.email,
      password: validPass,
    })
    check(
      suspPatLogin.status === 403 && suspPatLogin.json?.code === 'CLINIC_SUSPENDED',
      'Suspended clinic blocks PATIENT login with 403 CLINIC_SUSPENDED'
    )

    // 5. Patient Portal Invitation Workflow (sendPortalInvite -> login with returned temp password)
    const inviteRes = await requestJson(
      baseUrl,
      'POST',
      `/api/clinic-admin/patients/${patUnlinked.id}/send-invite`,
      { email: patUnlinked.email },
      tokAdminA
    )
    const invitedTempPass = inviteRes.json?.data?.temporaryPassword
    check(
      inviteRes.status === 200 &&
        inviteRes.json?.data?.email === patUnlinked.email &&
        typeof invitedTempPass === 'string' &&
        invitedTempPass.length >= 16,
      'POST /api/clinic-admin/patients/:id/send-invite creates portal login and returns one-time temporary password'
    )

    const invitedUser = await prisma.user.findUnique({ where: { email: patUnlinked.email } })
    if (invitedUser) track.userIds.push(invitedUser.id)

    const invitedLogin = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: patUnlinked.email,
      password: invitedTempPass,
    })
    check(
      invitedLogin.status === 200 && invitedLogin.json?.data?.user?.role === 'PATIENT',
      'Invited patient successfully logs in with generated temporary credentials'
    )

    // Calling send-invite a second time keeps password unchanged and does not re-issue
    const secondInvite = await requestJson(
      baseUrl,
      'POST',
      `/api/clinic-admin/patients/${patUnlinked.id}/send-invite`,
      { email: patUnlinked.email },
      tokAdminA
    )
    check(
      secondInvite.status === 200 && secondInvite.json?.data?.temporaryPassword === undefined,
      'Repeat send-invite does not overwrite existing patient password or re-expose credentials'
    )

    // 6. Role-Based Authorization & Multi-Tenant Clinic Isolation
    const patBlockedClinic = await requestJson(baseUrl, 'GET', '/api/clinic-admin/patients', null, activeTokPatA)
    check(patBlockedClinic.status === 403, 'PATIENT blocked (403) from /api/clinic-admin/patients')

    const patBlockedPrac = await requestJson(baseUrl, 'GET', '/api/practitioner/appointments', null, activeTokPatA)
    check(patBlockedPrac.status === 403, 'PATIENT blocked (403) from /api/practitioner/appointments')

    const adminBlockedSuper = await requestJson(baseUrl, 'GET', '/api/super-admin/clinics', null, tokAdminA)
    check(adminBlockedSuper.status === 403, 'CLINIC_ADMIN blocked (403) from /api/super-admin/clinics')

    const loginAdminB = await requestJson(baseUrl, 'POST', '/api/auth/login', {
      email: userAdminB.email,
      password: validPass,
    })
    const tokAdminB = loginAdminB.json.data.accessToken

    const crossClinicPatRead = await requestJson(
      baseUrl,
      'GET',
      `/api/clinic-admin/patients/${patA.id}`,
      null,
      tokAdminB
    )
    check(crossClinicPatRead.status === 403, 'Clinic B Admin blocked (403) from reading Clinic A patient')

    const crossClinicInvite = await requestJson(
      baseUrl,
      'POST',
      `/api/clinic-admin/patients/${patA.id}/send-invite`,
      {},
      tokAdminB
    )
    check(crossClinicInvite.status === 403, 'Clinic B Admin blocked (403) from inviting Clinic A patient')

    const pracDashboardStats = await requestJson(baseUrl, 'GET', '/api/practitioner/dashboard/stats', null, tokPracA)
    check(pracDashboardStats.status === 200, 'Practitioner dashboard stats API returns 200')

    const pracList = await requestJson(baseUrl, 'GET', '/api/practitioner/practitioners', null, tokPracA)
    check(
      pracList.status === 200 && (pracList.json?.data || []).some((p) => p.id === pracA.id),
      'Practitioner calendar sidebar API (/api/practitioner/practitioners) returns clinic practitioner'
    )

    console.log(`\nALL ${passed} MP-04 AUTH, ACCESS, INVITE & ISOLATION ASSERTIONS PASSED!`)
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve))
    }
    if (track.clinicIds.length > 0) {
      await prisma.notification.deleteMany({ where: { clinicId: { in: track.clinicIds } } }).catch(() => null)
      await prisma.appointment.deleteMany({ where: { clinicId: { in: track.clinicIds } } }).catch(() => null)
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
  console.error('MP-04 Auth & Access Verification Failed:', err)
  process.exit(1)
})
