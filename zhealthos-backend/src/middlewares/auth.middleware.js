const { verifyAccessToken } = require('../utils/token')
const prisma = require('../config/db')
const { checkUserClinicSuspended } = require('../utils/tenantContext')

const PASSWORD_CHANGE_ALLOWED_PREFIXES = [
  '/api/auth/me',
  '/api/auth/logout',
  '/api/auth/refresh',
  '/api/practitioner/change-password',
  '/api/practitioner/profile',
  '/api/clinic-admin/profile',
  '/api/patient/profile',
  '/api/super-admin/profile',
  '/api/sales/profile',
  '/api/sales/change-password',
  '/api/sales-executive/profile',
  '/api/sales-executive/change-password',
]

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization

    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1]
      if (token && token !== 'null' && token !== 'undefined') {
        try {
          const decoded = verifyAccessToken(token)
          const user = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: { id: true, email: true, name: true, role: true, status: true, profileData: true },
          })
          if (user && user.status === 'ACTIVE') {
            if (decoded.sid) {
              const activeSession = await prisma.refreshToken.findUnique({
                where: { id: decoded.sid },
                select: { id: true, expiresAt: true },
              })
              if (!activeSession || activeSession.expiresAt < new Date()) {
                return res.status(401).json({
                  success: false,
                  message: 'Session has been revoked or expired. Please log in again.',
                })
              }
            }
            const suspendedErr = await checkUserClinicSuspended(user)
            if (suspendedErr) {
              return res.status(suspendedErr.status).json({
                success: false,
                code: suspendedErr.code,
                message: suspendedErr.message,
              })
            }
            if (user.profileData && user.profileData.mustChangePassword === true) {
              const cleanPath = String(req.originalUrl || req.url || '').split('?')[0]
              const allowed = PASSWORD_CHANGE_ALLOWED_PREFIXES.some((prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`))
              if (!allowed) {
                return res.status(403).json({
                  success: false,
                  code: 'PASSWORD_CHANGE_REQUIRED',
                  message: 'You must change your temporary password before accessing this resource.',
                })
              }
            }
            req.user = user
            req.authSessionId = decoded.sid || null
            return next()
          }
        } catch (err) {
          // Token expired or invalid
        }
      }
    }

    return res.status(401).json({
      success: false,
      message: 'Authentication required. Missing or invalid token.',
    })
  } catch (error) {
    next(error)
  }
}

module.exports = authenticate
