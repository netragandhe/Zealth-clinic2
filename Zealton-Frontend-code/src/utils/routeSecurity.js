export const normalizeRoleForRoute = (role) => {
  if (!role) return ''
  const r = String(role).toLowerCase().trim()
  if (r === 'super_admin' || r === 'head_admin' || r === 'superadmin' || r === 'head-admin') return 'head_admin'
  if (r === 'clinic_admin' || r === 'clinic' || r === 'clinicadmin') return 'clinic'
  if (r === 'practitioner' || r === 'doctor') return 'practitioner'
  if (r === 'sales_executive' || r === 'sales' || r === 'salesexecutive') return 'sales'
  if (r === 'patient' || r === 'client') return 'patient'
  return r
}

export const getDefaultDashboardForRole = (role) => {
  const norm = normalizeRoleForRoute(role)
  switch (norm) {
    case 'head_admin':
      return '/head-admin/dashboard'
    case 'sales':
      return '/sales/dashboard'
    case 'practitioner':
      return '/practitioner/dashboard'
    case 'patient':
      return '/patient/dashboard'
    case 'clinic':
    default:
      return '/clinic-admin/dashboard'
  }
}
