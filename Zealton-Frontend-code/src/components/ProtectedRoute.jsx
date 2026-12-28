import React from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { normalizeRoleForRoute, getDefaultDashboardForRole } from '../utils/routeSecurity'

export { getDefaultDashboardForRole, normalizeRoleForRoute }

export default function ProtectedRoute({ children, allowedRoles }) {
  const location = useLocation()
  const token = typeof window !== 'undefined'
    ? (localStorage.getItem('token') || localStorage.getItem('accessToken'))
    : null
  const userRole = typeof window !== 'undefined'
    ? (localStorage.getItem('userRole') || '')
    : ''

  // 1. Unauthenticated users cannot access protected routes
  if (!token || token === 'null' || token === 'undefined') {
    return <Navigate to="/login" state={{ from: location }} replace />
  }

  // 2. Role-based authorization
  if (allowedRoles && allowedRoles.length > 0) {
    const normalizedUserRole = normalizeRoleForRoute(userRole)
    const normalizedAllowed = allowedRoles.map(normalizeRoleForRoute)

    // Head Admin / Super Admin has platform-wide oversight
    const isAuthorized = normalizedUserRole === 'head_admin' || normalizedAllowed.includes(normalizedUserRole)

    if (!isAuthorized) {
      // Prevent user from accessing another role's restricted module
      // Redirect to their own role's authorized dashboard
      const targetDashboard = getDefaultDashboardForRole(normalizedUserRole)
      return <Navigate to={targetDashboard} replace />
    }
  }

  return children
}
