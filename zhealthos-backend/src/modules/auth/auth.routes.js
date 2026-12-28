const express = require('express')
const { rateLimit, ipKeyGenerator } = require('express-rate-limit')
const router = express.Router()
const authController = require('./auth.controller')
const authenticate = require('../../middlewares/auth.middleware')

const createAuthLimiter = ({ windowMs, limit, message, skipSuccessfulRequests = false, keyGenerator }) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    ...(keyGenerator ? { keyGenerator } : {}),
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        message,
      })
    },
  })

const loginLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : ''
    const ip = ipKeyGenerator(req.ip || 'unknown')
    return `${ip}:${email || 'no-email'}`
  },
  message: 'Too many failed login attempts. Please try again in 15 minutes.',
})

const registerLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: 'Too many registration attempts. Please try again later.',
})

const refreshLimiter = createAuthLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: 'Too many token refresh requests. Please try again later.',
})

router.post('/login', loginLimiter, authController.login)
router.post('/register', registerLimiter, authController.register)
router.post('/refresh', refreshLimiter, authController.refresh)
router.get('/me', authenticate, authController.me)
router.post('/logout', authController.logout)

module.exports = router
