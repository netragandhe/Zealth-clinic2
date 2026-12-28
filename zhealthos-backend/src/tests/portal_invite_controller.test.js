const assert = require('node:assert/strict')
const { test } = require('node:test')
const bcrypt = require('bcryptjs')

let state

const prismaMock = {
  patient: {
    async findUnique() {
      return state.patient ? { ...state.patient } : null
    }
  },
  user: {
    async findUnique({ where }) {
      return state.users.find(user =>
        where.id ? user.id === where.id : user.email.toLowerCase() === where.email.toLowerCase()
      ) || null
    }
  },
  async $transaction(callback) {
    let createdUser
    let patientUpdate
    const transaction = {
      user: {
        async create({ data }) {
          if (state.createError) throw state.createError
          createdUser = { id: 'user-created', ...data }
          return createdUser
        }
      },
      patient: {
        async update({ data }) {
          patientUpdate = data
        }
      }
    }

    const result = await callback(transaction)
    if (createdUser) state.users.push(createdUser)
    if (patientUpdate) Object.assign(state.patient, patientUpdate)
    return result
  }
}

const dbPath = require.resolve('../config/db')
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: prismaMock
}

const controllerPath = require.resolve('../modules/clinic-admin/clinic-admin.controller')
delete require.cache[controllerPath]
const { sendPortalInvite } = require('../modules/clinic-admin/clinic-admin.controller')

const resetState = (overrides = {}) => {
  state = {
    patient: {
      id: 'patient-1',
      clinicId: 'clinic-a',
      userId: null,
      fullName: 'Taylor Patient',
      email: 'taylor@example.test'
    },
    users: [],
    createError: null,
    ...overrides
  }
}

const invoke = async ({ clinicId = 'clinic-a', email = undefined } = {}) => {
  const result = { status: 200, body: null, error: null }
  const res = {
    status(code) {
      result.status = code
      return res
    },
    json(body) {
      result.body = body
      return res
    }
  }

  await sendPortalInvite({
    params: { id: 'patient-1' },
    body: email ? { email } : {},
    headers: {},
    query: {},
    user: { id: 'staff-1', role: 'CLINIC_ADMIN', clinicId }
  }, res, error => {
    result.error = error
  })

  if (result.error) throw result.error
  return result
}

test('denies creating portal credentials outside the patient clinic', async () => {
  resetState()

  const result = await invoke({ clinicId: 'clinic-b' })

  assert.equal(result.status, 403)
  assert.equal(state.users.length, 0)
})

test('keeps an existing patient login password and profile data unchanged', async () => {
  const profileData = { clinicId: 'clinic-a', preferences: { theme: 'dark' } }
  const linkedUser = {
    id: 'user-existing',
    email: 'taylor@example.test',
    passwordHash: 'unchanged-hash',
    profileData
  }
  resetState({
    patient: {
      id: 'patient-1',
      clinicId: 'clinic-a',
      userId: linkedUser.id,
      fullName: 'Taylor Patient',
      email: linkedUser.email
    },
    users: [linkedUser]
  })

  const result = await invoke()

  assert.equal(result.status, 200)
  assert.equal(result.body.data.temporaryPassword, undefined)
  assert.match(result.body.message, /No password was changed and no email was sent/)
  assert.equal(linkedUser.passwordHash, 'unchanged-hash')
  assert.deepEqual(linkedUser.profileData, profileData)
})

test('creates a missing login and returns its temporary password once', async () => {
  resetState()

  const result = await invoke()

  assert.equal(result.status, 200)
  assert.equal(result.body.data.email, 'taylor@example.test')
  assert.equal(typeof result.body.data.temporaryPassword, 'string')
  assert.match(result.body.message, /Share these credentials .* no email was sent/)
  assert.equal(await bcrypt.compare(result.body.data.temporaryPassword, state.users[0].passwordHash), true)
  assert.deepEqual(state.users[0].profileData, { clinicId: 'clinic-a' })
  assert.equal(state.patient.userId, state.users[0].id)
})

test('returns 409 when the requested email belongs to another user', async () => {
  resetState({
    users: [{
      id: 'user-other',
      email: 'taylor@example.test',
      passwordHash: 'existing-hash'
    }]
  })

  const result = await invoke()

  assert.equal(result.status, 409)
  assert.equal(state.patient.userId, null)
  assert.equal(state.users.length, 1)
})

test('returns 409 for an email uniqueness race during account creation', async () => {
  const createError = new Error('Unique constraint failed')
  createError.code = 'P2002'
  createError.meta = { target: ['email'] }
  resetState({ createError })

  const result = await invoke()

  assert.equal(result.status, 409)
  assert.equal(state.patient.userId, null)
  assert.equal(state.users.length, 0)
})
