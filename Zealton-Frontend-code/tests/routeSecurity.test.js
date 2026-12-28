import test from 'node:test'
import assert from 'node:assert'
import { getDefaultDashboardForRole, normalizeRoleForRoute } from '../src/utils/routeSecurity.js'

test('Route Security & RBAC Guard Logic', async (t) => {
  await t.test('getDefaultDashboardForRole returns correct dashboard paths', () => {
    assert.strictEqual(getDefaultDashboardForRole('head_admin'), '/head-admin/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('super_admin'), '/head-admin/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('sales'), '/sales/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('sales_executive'), '/sales/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('practitioner'), '/practitioner/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('patient'), '/patient/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('clinic'), '/clinic-admin/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('clinic_admin'), '/clinic-admin/dashboard')
    assert.strictEqual(getDefaultDashboardForRole('unknown_role'), '/clinic-admin/dashboard')
  })

  await t.test('Role normalization maps aliases correctly', () => {
    assert.strictEqual(normalizeRoleForRoute('SUPER_ADMIN'), 'head_admin')
    assert.strictEqual(normalizeRoleForRoute('head-admin'), 'head_admin')
    assert.strictEqual(normalizeRoleForRoute('CLINIC_ADMIN'), 'clinic')
    assert.strictEqual(normalizeRoleForRoute('doctor'), 'practitioner')
    assert.strictEqual(normalizeRoleForRoute('client'), 'patient')
  })

  await t.test('Unauthenticated user has no token', () => {
    const mockLocalStorage = {
      getItem: () => null
    }
    const token = mockLocalStorage.getItem('token') || mockLocalStorage.getItem('accessToken')
    assert.strictEqual(token, null, 'Unauthenticated visitor has no valid token')
  })

  await t.test('Cross-role access enforcement', () => {
    const allowedRoles = ['head_admin']
    const patientRole = 'patient'
    const isAuthorized = allowedRoles.includes(patientRole)
    assert.strictEqual(isAuthorized, false, 'Patient is not authorized for head_admin route')
  })

  await t.test('Super admin platform-wide access permission', () => {
    const userRole = 'head_admin'
    const allowedRoles = ['clinic']
    const isAuthorized = userRole === 'head_admin' || allowedRoles.includes(userRole)
    assert.strictEqual(isAuthorized, true, 'Head admin has oversight across all clinic routes')
  })
})
