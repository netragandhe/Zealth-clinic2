const assert = require('node:assert/strict')
const { test } = require('node:test')

let state

const prismaMock = {
  clinic: {
    async findUnique({ where }) {
      return state.clinic?.id === where.id ? { ...state.clinic } : null
    },
    async updateMany({ where, data }) {
      if (
        state.clinic?.id !== where.id ||
        state.clinic?.salesperson !== where.salesperson
      ) {
        return { count: 0 }
      }
      Object.assign(state.clinic, data)
      return { count: 1 }
    },
    async update({ where, data }) {
      assert.equal(state.clinic?.id, where.id)
      Object.assign(state.clinic, data)
      return { ...state.clinic }
    }
  },
  salesUser: {
    async findUnique({ where }) {
      return state.salesUsers.find(
        salesUser => salesUser.email.toLowerCase() === where.email.toLowerCase()
      ) || null
    },
    async findMany({ where }) {
      return state.salesUsers.filter(
        salesUser => salesUser.name.toLowerCase() === where.name.toLowerCase()
      )
    }
  }
}

const dbPath = require.resolve('../config/db')
require.cache[dbPath] = {
  id: dbPath,
  filename: dbPath,
  loaded: true,
  exports: prismaMock
}

const controllerPath = require.resolve('../modules/sales-executive/sales-executive.controller')
delete require.cache[controllerPath]
const controller = require('../modules/sales-executive/sales-executive.controller')

const resetState = (overrides = {}) => {
  state = {
    clinic: {
      id: 'clinic-1',
      name: 'Clinic One',
      salesperson: 'Jane Doe',
      tier: 'Basic',
      revenue: 100,
      status: 'Active'
    },
    salesUsers: [
      { id: 'sales-1', name: 'Jane Doe', email: 'jane@example.test' }
    ],
    ...overrides
  }
}

const invokeUpdate = async ({ role = 'SALES_EXECUTIVE', email = 'jane@example.test', body = {} } = {}) => {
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

  await controller.updateClinic({
    params: { id: 'clinic-1' },
    body,
    user: { id: 'user-1', role, email, name: 'Jane Doe' }
  }, res, error => {
    result.error = error
  })

  if (result.error) throw result.error
  return result
}

test('allows a sales executive to update an assigned clinic', async () => {
  resetState()

  const result = await invokeUpdate({ body: { onboardingSteps: [true, true] } })

  assert.equal(result.status, 200)
  assert.deepEqual(state.clinic.onboardingSteps, [true, true])
})

test('rejects updates to clinics assigned to another salesperson', async () => {
  resetState({ clinic: { id: 'clinic-1', salesperson: 'Alex Smith' } })

  const result = await invokeUpdate({ body: { name: 'Changed name' } })

  assert.equal(result.status, 403)
  assert.equal(state.clinic.name, undefined)
})

test('fails closed when a clinic salesperson name is ambiguous', async () => {
  resetState({
    salesUsers: [
      { id: 'sales-1', name: 'Jane Doe', email: 'jane@example.test' },
      { id: 'sales-2', name: 'Jane Doe', email: 'jane2@example.test' }
    ]
  })

  const result = await invokeUpdate({ body: { name: 'Changed name' } })

  assert.equal(result.status, 403)
  assert.equal(state.clinic.name, 'Clinic One')
})

test('rejects sales changes to status, tier, revenue, and assignment', async () => {
  for (const body of [
    { status: 'Suspended' },
    { tier: 'Enterprise' },
    { revenue: 0 },
    { salesperson: 'Alex Smith' }
  ]) {
    resetState()

    const result = await invokeUpdate({ body })

    assert.equal(result.status, 403)
    assert.equal(state.clinic.status, 'Active')
    assert.equal(state.clinic.tier, 'Basic')
    assert.equal(state.clinic.revenue, 100)
  }
})

test('keeps full clinic updates available to super admins', async () => {
  resetState()

  const result = await invokeUpdate({
    role: 'SUPER_ADMIN',
    body: { status: 'Suspended', tier: 'Enterprise', revenue: 500 }
  })

  assert.equal(result.status, 200)
  assert.equal(state.clinic.status, 'Suspended')
  assert.equal(state.clinic.tier, 'Enterprise')
  assert.equal(state.clinic.revenue, 500)
})

test('does not register a sales clinic DELETE route or handler', () => {
  const routerPath = require.resolve('../modules/sales-executive/sales-executive.routes')
  delete require.cache[routerPath]
  const router = require('../modules/sales-executive/sales-executive.routes')
  const hasClinicDeleteRoute = router.stack.some(layer =>
    layer.route?.path === '/clinics/:id' && layer.route.methods.delete
  )

  assert.equal(hasClinicDeleteRoute, false)
  assert.equal(controller.deleteClinic, undefined)
})
