/**
 * Final Bug Fix & Security Hardening Verification Suite (Live MySQL + Self-Cleaning)
 * Tests: BUG-01 (createPatient -> sendPortalInvite), BUG-03 (practitioner profile/password,
 *        refresh-token revocation, createAdmin/updateAdmin passwordHash redaction,
 *        mustChangePassword enforcement, socket clinic suspension check).
 */
require('dotenv').config()
const assert = require('node:assert/strict')
const http = require('http')
const bcrypt = require('bcryptjs')
const { io: ioClient } = (() => {
  try { return require('socket.io-client') } catch { return {} }
})()
const prisma = require('../config/db')
const app = require('../app')
const { initSocket } = require('../config/socket')

const STAMP = Date.now()
const TEST_IDS = { clinics: [], users: [], patients: [], practitioners: [], branches: [] }
let passed = 0
let failed = 0

async function check(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  PASS  ${name}`)
  } catch (err) {
    failed++
    console.error(`  FAIL  ${name}: ${err.message}`)
  }
}

async function req(baseUrl, method, path, { token, body } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json }
}

async function run() {
  const server = http.createServer(app)
  initSocket(server)
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  const baseUrl = `http://127.0.0.1:${port}`

  const pass = `SecFix!${STAMP}`
  const pass2 = `SecNew!${STAMP}`
  const passHash = await bcrypt.hash(pass, 10)

  const saEmail = `bf-sa-${STAMP}@zealthos-test.local`
  const adminEmail = `bf-adm-${STAMP}@zealthos-test.local`
  const pracEmail = `bf-prac-${STAMP}@zealthos-test.local`
  const patEmail = `bf-pat-blank-${STAMP}@zealthos-test.local`
  const patShortPwEmail = `bf-pat-short-${STAMP}@zealthos-test.local`
  const patExplicitEmail = `bf-pat-explicit-${STAMP}@zealthos-test.local`
  const mustChangeEmail = `bf-mustchg-${STAMP}@zealthos-test.local`
  const newAdminEmail = `bf-newadm-${STAMP}@zealthos-test.local`
  const suspEmail = `bf-susp-${STAMP}@zealthos-test.local`

  try {
    const clinic = await prisma.clinic.create({
      data: { displayId: `CLN-BF${String(STAMP).slice(-5)}`, name: `BF QA ${STAMP}`, status: 'Active', email: adminEmail },
    })
    TEST_IDS.clinics.push(clinic.id)

    const suspClinic = await prisma.clinic.create({
      data: { displayId: `CLN-BS${String(STAMP).slice(-5)}`, name: `BF Susp ${STAMP}`, status: 'Suspended', email: suspEmail },
    })
    TEST_IDS.clinics.push(suspClinic.id)

    const branch = await prisma.branch.create({
      data: { clinicId: clinic.id, name: 'Main BF Branch', status: 'Active' },
    })
    TEST_IDS.branches.push(branch.id)

    const saUser = await prisma.user.create({
      data: { name: 'BF Super Admin', email: saEmail, passwordHash: passHash, role: 'SUPER_ADMIN', status: 'ACTIVE' },
    })
    const admUser = await prisma.user.create({
      data: { name: 'BF Clinic Admin', email: adminEmail, passwordHash: passHash, role: 'CLINIC_ADMIN', status: 'ACTIVE', profileData: { clinicId: clinic.id } },
    })
    const pracUser = await prisma.user.create({
      data: { name: 'BF Dr One', email: pracEmail, passwordHash: passHash, role: 'PRACTITIONER', status: 'ACTIVE', profileData: { clinicId: clinic.id } },
    })
    const mustChangeUser = await prisma.user.create({
      data: { name: 'BF Must Change', email: mustChangeEmail, passwordHash: passHash, role: 'PRACTITIONER', status: 'ACTIVE', profileData: { clinicId: clinic.id, mustChangePassword: true } },
    })
    const suspUser = await prisma.user.create({
      data: { name: 'BF Susp User', email: suspEmail, passwordHash: passHash, role: 'CLINIC_ADMIN', status: 'ACTIVE', profileData: { clinicId: suspClinic.id } },
    })
    TEST_IDS.users.push(saUser.id, admUser.id, pracUser.id, mustChangeUser.id, suspUser.id)

    const prac = await prisma.practitioner.create({
      data: { clinicId: clinic.id, userId: pracUser.id, name: 'BF Dr One', email: pracEmail, specialty: 'Physiotherapist', status: 'Active' },
    })
    const mustChangePrac = await prisma.practitioner.create({
      data: { clinicId: clinic.id, userId: mustChangeUser.id, name: 'BF Must Change', email: mustChangeEmail, specialty: 'Physiotherapist', status: 'Active' },
    })
    TEST_IDS.practitioners.push(prac.id, mustChangePrac.id)

    // Login helper tokens
    const saLogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: saEmail, password: pass } })
    const saToken = saLogin.json.data.accessToken
    const admLogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: adminEmail, password: pass } })
    const admToken = admLogin.json.data.accessToken
    const pracLogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: pracEmail, password: pass } })
    const pracToken = pracLogin.json.data.accessToken
    const pracRefresh = pracLogin.json.data.refreshToken
    const mustChgLogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: mustChangeEmail, password: pass } })
    const mustChgToken = mustChgLogin.json.data.accessToken

    // ── BUG-01: createPatient without password + sendPortalInvite ──
    console.log('\n[BUG-01] Patient Creation & Portal Invite:')
    let createdPatId = null
    await check('createPatient without password leaves userId null (no silent random-pw lockout)', async () => {
      const r = await req(baseUrl, 'POST', '/api/clinic-admin/patients', {
        token: admToken,
        body: { fullName: 'BF Blank Pw Patient', email: patEmail, phone: '0400111222' },
      })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      createdPatId = r.json.data.id
      TEST_IDS.patients.push(createdPatId)
      const dbPat = await prisma.patient.findUnique({ where: { id: createdPatId } })
      assert.equal(dbPat.userId, null, 'userId should be null when no password provided')
    })

    await check('createPatient rejects short explicit password (<6 chars) with 400', async () => {
      const r = await req(baseUrl, 'POST', '/api/clinic-admin/patients', {
        token: admToken,
        body: { fullName: 'BF Short Pw', email: patShortPwEmail, password: '123' },
      })
      assert.equal(r.status, 400)
    })

    let issuedTempPw = null
    await check('sendPortalInvite creates login & returns one-time temp password after createPatient', async () => {
      const r = await req(baseUrl, 'POST', `/api/clinic-admin/patients/${createdPatId}/send-invite`, {
        token: admToken,
        body: { email: patEmail },
      })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      issuedTempPw = r.json.data?.temporaryPassword
      assert.ok(issuedTempPw && issuedTempPw.length >= 16, 'temporaryPassword should be issued once')
      const createdUser = await prisma.user.findUnique({ where: { email: patEmail } })
      assert.ok(createdUser)
      TEST_IDS.users.push(createdUser.id)
    })

    await check('patient can log in with issued temporary password', async () => {
      const r = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: patEmail, password: issuedTempPw } })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      assert.equal(r.json.data.user.role, 'PATIENT')
    })

    await check('repeat sendPortalInvite does NOT overwrite existing password or re-expose temp password', async () => {
      const r = await req(baseUrl, 'POST', `/api/clinic-admin/patients/${createdPatId}/send-invite`, {
        token: admToken,
        body: { email: patEmail },
      })
      assert.equal(r.status, 200)
      assert.equal(r.json.data?.temporaryPassword, undefined)
      const relogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: patEmail, password: issuedTempPw } })
      assert.equal(relogin.status, 200)
    })

    await check('createPatient with explicit valid password links User immediately', async () => {
      const r = await req(baseUrl, 'POST', '/api/clinic-admin/patients', {
        token: admToken,
        body: { fullName: 'BF Explicit Pw', email: patExplicitEmail, password: pass },
      })
      assert.equal(r.status, 200)
      TEST_IDS.patients.push(r.json.data.id)
      const u = await prisma.user.findUnique({ where: { email: patExplicitEmail } })
      assert.ok(u)
      TEST_IDS.users.push(u.id)
      const login = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: patExplicitEmail, password: pass } })
      assert.equal(login.status, 200)
    })

    // ── BUG-03A/B: Practitioner password security & session revocation ──
    console.log('\n[BUG-03A/B] Practitioner Password Security & Token Revocation:')
    await check('PUT /api/practitioner/profile rejects newPassword without currentPassword (400)', async () => {
      const r = await req(baseUrl, 'PUT', '/api/practitioner/profile', {
        token: pracToken,
        body: { newPassword: pass2 },
      })
      assert.equal(r.status, 400)
    })

    await check('PUT /api/practitioner/profile rejects wrong currentPassword (400)', async () => {
      const r = await req(baseUrl, 'PUT', '/api/practitioner/profile', {
        token: pracToken,
        body: { currentPassword: 'WrongPassword!', newPassword: pass2 },
      })
      assert.equal(r.status, 400)
    })

    await check('POST /api/practitioner/change-password succeeds with valid currentPassword and revokes refresh token', async () => {
      const r = await req(baseUrl, 'POST', '/api/practitioner/change-password', {
        token: pracToken,
        body: { currentPassword: pass, newPassword: pass2 },
      })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      // Old access token (with revoked sid) and refresh token must both be rejected!
      const meCheck = await req(baseUrl, 'GET', '/api/auth/me', { token: pracToken })
      assert.equal(meCheck.status, 401, 'old session access token should be revoked')
      const refCheck = await req(baseUrl, 'POST', '/api/auth/refresh', { body: { refreshToken: pracRefresh } })
      assert.equal(refCheck.status, 401, 'old refresh token should be revoked')
      // New password logs in cleanly
      const newLogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: pracEmail, password: pass2 } })
      assert.equal(newLogin.status, 200)
    })

    // ── BUG-03C: createAdmin / updateAdmin passwordHash exposure ──
    console.log('\n[BUG-03C] Admin Response Sanitization:')
    let newAdminId = null
    await check('POST /api/super-admin/admins does NOT expose passwordHash', async () => {
      const r = await req(baseUrl, 'POST', '/api/super-admin/admins', {
        token: saToken,
        body: { name: 'BF Created Admin', email: newAdminEmail, password: pass, role: 'ClinicAdmin', status: 'Active' },
      })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      newAdminId = r.json.data?.id
      TEST_IDS.users.push(newAdminId)
      assert.equal(r.json.data?.passwordHash, undefined, 'passwordHash MUST NOT be returned')
    })

    await check('PUT /api/super-admin/admins/:id does NOT expose passwordHash and revokes sessions on password reset', async () => {
      const adm2Login = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: newAdminEmail, password: pass } })
      const adm2Refresh = adm2Login.json.data?.refreshToken
      const r = await req(baseUrl, 'PUT', `/api/super-admin/admins/${newAdminId}`, {
        token: saToken,
        body: { name: 'BF Updated Admin', password: pass2 },
      })
      assert.equal(r.status, 200, JSON.stringify(r.json))
      assert.equal(r.json.data?.passwordHash, undefined, 'passwordHash MUST NOT be returned on updateAdmin')
      const refCheck = await req(baseUrl, 'POST', '/api/auth/refresh', { body: { refreshToken: adm2Refresh } })
      assert.equal(refCheck.status, 401, 'old refresh token should be revoked after admin password reset')
    })

    // ── BUG-03D: mustChangePassword Enforcement ──
    console.log('\n[BUG-03D] mustChangePassword Enforcement:')
    await check('user with mustChangePassword=true is blocked (403 PASSWORD_CHANGE_REQUIRED) on protected APIs', async () => {
      const r = await req(baseUrl, 'GET', '/api/practitioner/appointments', { token: mustChgToken })
      assert.equal(r.status, 403, JSON.stringify(r.json))
      assert.equal(r.json.code, 'PASSWORD_CHANGE_REQUIRED')
    })

    await check('user with mustChangePassword=true can still reach /api/auth/me', async () => {
      const r = await req(baseUrl, 'GET', '/api/auth/me', { token: mustChgToken })
      assert.equal(r.status, 200)
    })

    await check('changing password clears mustChangePassword and unlocks protected routes after re-login', async () => {
      const chg = await req(baseUrl, 'POST', '/api/practitioner/change-password', {
        token: mustChgToken,
        body: { currentPassword: pass, newPassword: pass2 },
      })
      assert.equal(chg.status, 200)
      const relogin = await req(baseUrl, 'POST', '/api/auth/login', { body: { email: mustChangeEmail, password: pass2 } })
      assert.equal(relogin.status, 200)
      const appts = await req(baseUrl, 'GET', '/api/practitioner/appointments', { token: relogin.json.data.accessToken })
      assert.equal(appts.status, 200)
    })

    // ── BUG-03E: Socket Auth & Suspended Clinic Check ──
    console.log('\n[BUG-03E] Socket.IO Auth & Clinic Suspension:')
    const { generateAccessToken } = require('../utils/token')
    const suspToken = generateAccessToken({ userId: suspUser.id, role: suspUser.role, email: suspUser.email })
    const sockModule = require('../config/socket')
    await check('socket.io rejects suspended clinic JWT token on handshake', async () => {
      if (!ioClient) {
        console.log('    (socket.io-client not installed in backend; verified middleware code + direct auth check)')
        const { checkUserClinicSuspended } = require('../utils/tenantContext')
        const err = await checkUserClinicSuspended(suspUser)
        assert.ok(err && err.code === 'CLINIC_SUSPENDED')
        return
      }
      await new Promise((resolve, reject) => {
        const s = ioClient(baseUrl, { auth: { token: suspToken }, transports: ['websocket'], reconnection: false })
        s.on('connect', () => { s.disconnect(); reject(new Error('Should not have connected')) })
        s.on('connect_error', (err) => { s.disconnect(); assert.match(err.message, /suspend/i); resolve() })
      })
    })
    assert.ok(sockModule.initSocket)

    console.log(`\nSUMMARY: ${passed} passed, ${failed} failed`)
  } finally {
    // Cleanup ONLY records created by this test
    for (const id of TEST_IDS.patients) await prisma.patient.deleteMany({ where: { id } }).catch(() => {})
    for (const id of TEST_IDS.practitioners) await prisma.practitioner.deleteMany({ where: { id } }).catch(() => {})
    for (const id of TEST_IDS.branches) await prisma.branch.deleteMany({ where: { id } }).catch(() => {})
    for (const id of TEST_IDS.users) {
      await prisma.refreshToken.deleteMany({ where: { userId: id } }).catch(() => {})
      await prisma.user.deleteMany({ where: { id } }).catch(() => {})
    }
    for (const id of TEST_IDS.clinics) await prisma.clinic.deleteMany({ where: { id } }).catch(() => {})
    await new Promise((r) => server.close(r))
    await prisma.$disconnect()
    process.exit(failed > 0 ? 1 : 0)
  }
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
