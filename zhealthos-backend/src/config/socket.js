const { Server } = require('socket.io')
const { verifyAccessToken } = require('../utils/token')
const prisma = require('./db')
const { resolveClinicIdFromReq, checkUserClinicSuspended } = require('../utils/tenantContext')

let io = null

const KNOWN_ROLES = new Set(['SUPER_ADMIN', 'HEAD_ADMIN', 'CLINIC_ADMIN', 'PRACTITIONER', 'SALES_EXECUTIVE', 'SALES', 'PATIENT'])

function getAllowedRoomsForSocket(socket) {
  const user = socket.user
  if (!user) return new Set()

  const role = String(user.role || '').toUpperCase()
  const clinicId = user.clinicId || null
  const allowed = new Set([`room:user_${user.id}`])

  if (role) {
    allowed.add(`room:role_${role}`)
  }
  if (role === 'SALES_EXECUTIVE' || role === 'SALES') {
    allowed.add('room:sales')
  }
  if (role === 'SUPER_ADMIN' || role === 'HEAD_ADMIN') {
    allowed.add('room:role_SUPER_ADMIN')
    allowed.add('room:super_admin')
  }
  if (clinicId) {
    allowed.add(`room:clinic_${clinicId}`)
    if (role) {
      allowed.add(`room:clinic_${clinicId}_role_${role}`)
    }
  }
  return allowed
}

async function canAccessConversation(socket, conversationId) {
  const userId = socket.user?.id
  if (!userId || !conversationId) return false
  const conv = String(conversationId).trim()
  if (!conv) return false

  const role = String(socket.user?.role || '').toUpperCase()
  const clinicId = socket.user?.clinicId || null
  const selfAliases = new Set([String(userId)])
  if (['CLINIC_ADMIN', 'CLINIC', 'ADMIN', 'CLINIC ADMIN'].includes(role) && clinicId) {
    selfAliases.add(`clinic_admin_${clinicId}`)
    selfAliases.add(`clinic_${clinicId}`)
  }
  if (['SUPER_ADMIN', 'HEAD_ADMIN', 'SUPER-ADMIN', 'SUPER ADMIN'].includes(role)) {
    selfAliases.add('super_admin_hq')
  }

  if (conv.includes('__')) {
    const parts = conv.split('__')
    const hasSelf = parts.some(p => selfAliases.has(p))
    if (!hasSelf) return false
    const otherClinicAdminPart = parts.find(p => p.startsWith('clinic_admin_') && !selfAliases.has(p))
    if (otherClinicAdminPart && !selfAliases.has('super_admin_hq')) {
      const targetClinicId = otherClinicAdminPart.slice('clinic_admin_'.length)
      if (!clinicId || targetClinicId !== clinicId) return false
    }
    return true
  }

  try {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT 1 FROM \`live_chat_messages\` WHERE \`conversationId\` = ? AND (\`senderId\` = ? OR \`recipientId\` = ?) LIMIT 1`,
      conv,
      userId,
      userId
    )
    return Array.isArray(rows) && rows.length > 0
  } catch (err) {
    return false
  }
}

function resolveNotificationRooms({ clinicId = null, target = 'CLINIC_ADMIN', userId = null } = {}) {
  const rooms = new Set()
  const rawTarget = target ? String(target).trim() : ''
  const upperTarget = rawTarget.toUpperCase()

  if (upperTarget === 'SUPER_ADMIN' || upperTarget === 'HEAD_ADMIN') {
    rooms.add('room:role_SUPER_ADMIN')
  } else if (upperTarget === 'SALES_EXECUTIVE' || upperTarget === 'SALES') {
    rooms.add('room:sales')
  } else if (clinicId && KNOWN_ROLES.has(upperTarget)) {
    rooms.add(`room:clinic_${clinicId}_role_${upperTarget}`)
  } else if (clinicId && upperTarget === 'ALL') {
    rooms.add(`room:clinic_${clinicId}`)
  } else if (rawTarget && !KNOWN_ROLES.has(upperTarget) && upperTarget !== 'ALL') {
    rooms.add(`room:user_${rawTarget}`)
  } else if (upperTarget === 'ALL' && !clinicId) {
    rooms.add('room:role_SUPER_ADMIN')
    rooms.add('room:sales')
  }

  if (userId) {
    rooms.add(`room:user_${userId}`)
  }

  return Array.from(rooms)
}

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: {
      origin: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
      credentials: true,
    },
  })

  // Authenticate every WebSocket connection with the same checks as auth.middleware.js
  io.use(async (socket, next) => {
    try {
      let token = socket.handshake.auth?.token || socket.handshake.headers?.authorization || ''
      if (typeof token === 'string' && token.startsWith('Bearer ')) {
        token = token.slice(7).trim()
      }

      if (!token || token === 'null' || token === 'undefined') {
        return next(new Error('Authentication required. Missing or invalid token.'))
      }

      const decoded = verifyAccessToken(token)
      const user = await prisma.user.findUnique({
        where: { id: decoded.userId },
        select: { id: true, email: true, name: true, role: true, status: true, profileData: true },
      })

      if (!user || user.status !== 'ACTIVE') {
        return next(new Error('Authentication required. User inactive or not found.'))
      }

      if (decoded.sid) {
        const activeSession = await prisma.refreshToken.findUnique({
          where: { id: decoded.sid },
          select: { id: true, expiresAt: true },
        })
        if (!activeSession || activeSession.expiresAt < new Date()) {
          return next(new Error('Session has been revoked or expired. Please log in again.'))
        }
      }

      const suspendedErr = await checkUserClinicSuspended(user)
      if (suspendedErr) {
        return next(new Error(suspendedErr.message || 'Clinic account is suspended.'))
      }

      const clinicId = await resolveClinicIdFromReq({
        user,
        headers: socket.handshake.headers || {},
        query: socket.handshake.query || {},
      })

      socket.user = { ...user, clinicId: clinicId || null }
      socket.authSessionId = decoded.sid || null
      return next()
    } catch (err) {
      return next(new Error('Authentication failed. Invalid or expired token.'))
    }
  })

  io.on('connection', (socket) => {
    const allowedRooms = getAllowedRoomsForSocket(socket)
    for (const r of allowedRooms) {
      socket.join(r)
    }
    console.log(`⚡ WebSocket Client connected: ${socket.id} (user: ${socket.user?.id}, role: ${socket.user?.role})`)

    socket.on('join:room', (room) => {
      if (!room || !allowedRooms.has(String(room))) {
        console.warn(`🚫 Blocked unauthorized join:room "${room}" by user ${socket.user?.id}`)
        return
      }
      socket.join(String(room))
    })

    socket.on('leave:room', (room) => {
      if (room) socket.leave(String(room))
    })

    // Universal Live Chat real-time room events (membership validated)
    socket.on('chat:join', async (conversationId) => {
      if (!(await canAccessConversation(socket, conversationId))) {
        console.warn(`🚫 Blocked unauthorized chat:join "${conversationId}" by user ${socket.user?.id}`)
        return
      }
      socket.join(String(conversationId))
    })

    socket.on('chat:leave', (conversationId) => {
      if (conversationId) socket.leave(String(conversationId))
    })

    socket.on('chat:typing', async (data) => {
      const convId = data?.conversationId
      if (!(await canAccessConversation(socket, convId))) return
      socket.to(String(convId)).emit('chat:typing', {
        ...data,
        senderId: socket.user.id,
        senderName: socket.user.name || data?.senderName,
      })
    })

    socket.on('chat:stop_typing', async (data) => {
      const convId = data?.conversationId
      if (!(await canAccessConversation(socket, convId))) return
      socket.to(String(convId)).emit('chat:stop_typing', {
        ...data,
        senderId: socket.user.id,
      })
    })

    socket.on('disconnect', () => {
      console.log(`🔌 WebSocket Client disconnected: ${socket.id}`)
    })
  })

  return io
}

function getIO() {
  if (!io) {
    console.warn('⚠️ Socket.io not initialized yet')
  }
  return io
}

function emitEvent(event, data, room = null) {
  if (!io) return
  const rooms = Array.isArray(room)
    ? room.filter(Boolean).map(String)
    : (room ? [String(room)] : [])
  if (rooms.length === 0) {
    console.warn(`⚠️ Blocked global socket emit for "${event}" — explicit room required`)
    return
  }
  io.to(rooms).emit(event, data)
}

module.exports = {
  initSocket,
  getIO,
  emitEvent,
  resolveNotificationRooms,
}
