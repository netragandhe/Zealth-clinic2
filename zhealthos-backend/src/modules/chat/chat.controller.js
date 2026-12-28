const prisma = require('../../config/db')
const { emitEvent } = require('../../config/socket')
const { resolveClinicIdFromReq } = require('../../utils/tenantContext')
const crypto = require('crypto')

// Ensure live_chat_messages table exists in MySQL database
let tableInitialized = false
const initChatTable = async () => {
  if (tableInitialized) return
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS \`live_chat_messages\` (
        \`id\` VARCHAR(191) NOT NULL PRIMARY KEY,
        \`conversationId\` VARCHAR(191) NOT NULL,
        \`senderId\` VARCHAR(191) NOT NULL,
        \`senderName\` VARCHAR(191) NOT NULL,
        \`senderRole\` VARCHAR(191) NOT NULL,
        \`recipientId\` VARCHAR(191) NULL,
        \`recipientName\` VARCHAR(191) NULL,
        \`recipientRole\` VARCHAR(191) NULL,
        \`clinicId\` VARCHAR(191) NULL,
        \`text\` TEXT NOT NULL,
        \`attachments\` JSON NULL,
        \`isRead\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`isRecalled\` BOOLEAN NOT NULL DEFAULT FALSE,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        INDEX \`idx_conv_created\` (\`conversationId\`, \`createdAt\`),
        INDEX \`idx_sender_recip\` (\`senderId\`, \`recipientId\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `)
    const existingCols = await prisma.$queryRawUnsafe(
      `SHOW COLUMNS FROM \`live_chat_messages\` LIKE 'isRecalled'`
    )
    if (!Array.isArray(existingCols) || existingCols.length === 0) {
      await prisma.$executeRawUnsafe(`ALTER TABLE \`live_chat_messages\` ADD COLUMN \`isRecalled\` BOOLEAN NOT NULL DEFAULT FALSE;`)
    }
    tableInitialized = true
  } catch (err) {
    console.warn('⚠️ live_chat_messages table init notice:', err.message)
  }
}

// Generate consistent 1-on-1 Room ID
const getConversationId = (id1, id2) => {
  return [String(id1), String(id2)].sort().join('__')
}

const getRoleFlags = (rawRoleValue) => {
  const rawRole = String(rawRoleValue || '').toUpperCase().trim()
  const isSuperAdmin = rawRole === 'SUPER_ADMIN' || rawRole === 'HEAD_ADMIN' || rawRole === 'SUPER-ADMIN' || rawRole === 'SUPER ADMIN'
  const isClinicAdmin = !isSuperAdmin && (rawRole === 'CLINIC_ADMIN' || rawRole === 'CLINIC' || rawRole === 'ADMIN' || rawRole === 'CLINIC ADMIN')
  const isPractitioner = !isSuperAdmin && !isClinicAdmin && (rawRole === 'PRACTITIONER' || rawRole === 'DOCTOR')
  const isSales = !isSuperAdmin && !isClinicAdmin && !isPractitioner && (rawRole === 'SALES_EXECUTIVE' || rawRole === 'SALES' || rawRole === 'SALES EXECUTIVE')
  const isPatient = !isSuperAdmin && !isClinicAdmin && !isPractitioner && !isSales && rawRole === 'PATIENT'
  return { isSuperAdmin, isClinicAdmin, isPractitioner, isSales, isPatient }
}

const buildScopedContactsForUser = async (req) => {
  const user = req.user
  const currentUserId = user.id
  const { isSuperAdmin, isClinicAdmin, isPractitioner, isSales, isPatient } = getRoleFlags(user.role)

  let clinicId = await resolveClinicIdFromReq(req)
  let contacts = []

  const superAdminUser = await prisma.user.findFirst({
    where: { role: 'SUPER_ADMIN' }
  }).catch(() => null)
  const superAdminId = superAdminUser?.id || 'super_admin_hq'

  if (isPatient) {
    const patient = await prisma.patient.findFirst({
      where: { OR: [{ userId: currentUserId }, { email: user.email }] }
    }).catch(() => null)

    if (patient?.clinicId) clinicId = patient.clinicId
    if (!clinicId && prisma.appointment) {
      const appt = await prisma.appointment.findFirst({
        where: { patientId: patient?.id, clinicId: { not: null } }
      }).catch(() => null)
      if (appt?.clinicId) clinicId = appt.clinicId
    }

    const practitioners = clinicId
      ? await prisma.practitioner.findMany({ where: { clinicId, status: 'Active' }, orderBy: { name: 'asc' } }).catch(() => [])
      : []

    const clinic = clinicId ? await prisma.clinic.findUnique({ where: { id: clinicId } }).catch(() => null) : null
    const clinicName = clinic?.name || 'Clinic'

    practitioners.forEach((p, idx) => {
      contacts.push({
        id: p.userId || p.id,
        targetId: p.userId || p.id,
        name: p.name,
        role: p.specialty || 'Practitioner',
        roleCategory: 'PRACTITIONER',
        avatar: p.avatarUrl || (idx % 2 === 0 ? 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150' : 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150'),
        clinicName,
        online: true,
        badgeColor: '#30D2BE'
      })
    })

    contacts.push({
      id: `clinic_admin_${clinicId || 'main'}`,
      targetId: `clinic_admin_${clinicId || 'main'}`,
      name: `${clinicName} Front Desk & Reception`,
      role: 'Clinic Administration',
      roleCategory: 'CLINIC_ADMIN',
      avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150',
      clinicName,
      online: true,
      badgeColor: '#8C4BFF'
    })
  } else if (isPractitioner) {
    const pract = await prisma.practitioner.findFirst({
      where: { OR: [{ userId: currentUserId }, { email: user.email }] }
    }).catch(() => null)

    if (pract?.clinicId) clinicId = pract.clinicId

    const [patients, fellowDocs, clinic] = await Promise.all([
      clinicId ? prisma.patient.findMany({ where: { clinicId }, orderBy: { fullName: 'asc' } }).catch(() => []) : [],
      clinicId ? prisma.practitioner.findMany({ where: { clinicId, id: { not: pract?.id } } }).catch(() => []) : [],
      clinicId ? prisma.clinic.findUnique({ where: { id: clinicId } }).catch(() => null) : null
    ])

    const clinicName = clinic?.name || 'Clinic'

    contacts.push({
      id: `clinic_admin_${clinicId || 'main'}`,
      targetId: `clinic_admin_${clinicId || 'main'}`,
      name: `${clinicName} Reception & Front Desk`,
      role: 'Clinic Administration',
      roleCategory: 'CLINIC_ADMIN',
      avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150',
      clinicName,
      online: true,
      badgeColor: '#8C4BFF'
    })

    fellowDocs.forEach(d => {
      contacts.push({
        id: d.userId || d.id,
        targetId: d.userId || d.id,
        name: d.name,
        role: d.specialty || 'Colleague Doctor',
        roleCategory: 'PRACTITIONER',
        avatar: d.avatarUrl || 'https://images.unsplash.com/photo-1622253692010-333f2da6031d?w=150',
        clinicName,
        online: true,
        badgeColor: '#30D2BE'
      })
    })

    patients.forEach(p => {
      contacts.push({
        id: p.userId || p.id,
        targetId: p.userId || p.id,
        name: p.fullName,
        role: 'Patient Client',
        roleCategory: 'PATIENT',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        clinicName,
        online: true,
        badgeColor: '#3B82F6'
      })
    })
  } else if (isClinicAdmin) {
    const [practitioners, patients, clinic] = await Promise.all([
      clinicId ? prisma.practitioner.findMany({ where: { clinicId } }).catch(() => []) : [],
      clinicId ? prisma.patient.findMany({ where: { clinicId } }).catch(() => []) : [],
      clinicId ? prisma.clinic.findUnique({ where: { id: clinicId } }).catch(() => null) : null
    ])

    const clinicName = clinic?.name || 'Clinic'

    contacts.push({
      id: superAdminId,
      targetId: superAdminId,
      name: superAdminUser?.name || 'ZealthOS Platform Admin',
      role: 'Super Admin HQ',
      roleCategory: 'HEAD_ADMIN',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      clinicName: 'ZealthOS HQ',
      online: true,
      badgeColor: '#8C4BFF'
    })

    practitioners.forEach(p => {
      contacts.push({
        id: p.userId || p.id,
        targetId: p.userId || p.id,
        name: p.name,
        role: p.specialty || 'Practitioner Staff',
        roleCategory: 'PRACTITIONER',
        avatar: p.avatarUrl || 'https://images.unsplash.com/photo-1559839734-2b71ea197ec2?w=150',
        clinicName,
        online: true,
        badgeColor: '#30D2BE'
      })
    })

    patients.forEach(p => {
      contacts.push({
        id: p.userId || p.id,
        targetId: p.userId || p.id,
        name: p.fullName,
        role: 'Registered Patient',
        roleCategory: 'PATIENT',
        avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
        clinicName,
        online: true,
        badgeColor: '#3B82F6'
      })
    })
  } else if (isSales) {
    const [leads, salesReps] = await Promise.all([
      prisma.salesLead ? prisma.salesLead.findMany({ take: 20, orderBy: { createdAt: 'desc' } }).catch(() => []) : [],
      prisma.salesUser ? prisma.salesUser.findMany({ take: 20 }).catch(() => []) : []
    ])

    contacts.push({
      id: superAdminId,
      targetId: superAdminId,
      name: superAdminUser?.name || 'ZealthOS Platform Admin',
      role: 'Super Admin HQ',
      roleCategory: 'HEAD_ADMIN',
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
      clinicName: 'ZealthOS HQ',
      online: true,
      badgeColor: '#8C4BFF'
    })

    salesReps.forEach(s => {
      if (s.email?.toLowerCase().trim() !== user.email?.toLowerCase().trim()) {
        contacts.push({
          id: s.id,
          targetId: s.id,
          name: s.name,
          role: 'Sales Representative',
          roleCategory: 'SALES_EXECUTIVE',
          avatar: s.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
          clinicName: s.territory || 'National Sales',
          online: true,
          badgeColor: '#F59E0B'
        })
      }
    })

    leads.forEach(l => {
      contacts.push({
        id: `lead_${l.id}`,
        targetId: `lead_${l.id}`,
        name: l.contactPerson || l.companyName || 'Sales Prospect',
        role: `Lead (${l.stage || 'Pipeline'})`,
        roleCategory: 'LEAD',
        avatar: 'https://images.unsplash.com/photo-1560250097-0b93528c311a?w=150',
        clinicName: l.companyName || 'Clinic Prospect',
        online: true,
        badgeColor: '#10B981'
      })
    })
  } else {
    const [clinics, salesUsers, clinicAuthUsers, salesAuthUsers] = await Promise.all([
      prisma.clinic.findMany({ orderBy: { name: 'asc' } }).catch(() => []),
      prisma.salesUser ? prisma.salesUser.findMany({ orderBy: { name: 'asc' } }).catch(() => []) : [],
      prisma.user ? prisma.user.findMany({ where: { role: 'CLINIC_ADMIN' } }).catch(() => []) : [],
      prisma.user ? prisma.user.findMany({ where: { role: 'SALES_EXECUTIVE' } }).catch(() => []) : []
    ])

    clinics.forEach(c => {
      const cAuth = clinicAuthUsers.find(u => u.clinicId === c.id || (u.profileData && u.profileData.clinicId === c.id)) || clinicAuthUsers.find(u => u.email?.toLowerCase().trim() === c.email?.toLowerCase().trim())
      const targetId = cAuth?.id || `clinic_${c.id}`

      contacts.push({
        id: targetId,
        targetId: targetId,
        name: `${c.name} (Admin Channel)`,
        role: `Clinic Partner (${c.tier || 'Enterprise'})`,
        roleCategory: 'CLINIC_ADMIN',
        avatar: c.logoUrl || 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=150',
        clinicName: c.name,
        online: true,
        badgeColor: '#0E1B33'
      })
    })

    salesUsers.forEach(s => {
      const sAuth = salesAuthUsers.find(u => u.email?.toLowerCase().trim() === s.email?.toLowerCase().trim()) || salesAuthUsers.find(u => u.id === s.id)
      const targetId = sAuth?.id || s.id

      contacts.push({
        id: targetId,
        targetId: targetId,
        name: s.name || 'Sales Executive',
        role: s.role || 'Sales Executive',
        roleCategory: 'SALES_EXECUTIVE',
        avatar: s.avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150',
        clinicName: s.territory || 'ZealthOS Sales Team',
        online: true,
        badgeColor: '#F59E0B'
      })
    })
  }

  return { contacts, clinicId, isSuperAdmin, isClinicAdmin }
}

const verifyConversationAccess = async (req, conversationId) => {
  const user = req.user
  const { isSuperAdmin, isClinicAdmin } = getRoleFlags(user.role)
  const clinicId = await resolveClinicIdFromReq(req)
  const parts = String(conversationId || '').split('__').filter(Boolean)

  if (parts.length !== 2) {
    return { allowed: false, clinicId }
  }

  const selfAliases = new Set([String(user.id)])
  if (isClinicAdmin && clinicId) {
    selfAliases.add(`clinic_admin_${clinicId}`)
    selfAliases.add(`clinic_${clinicId}`)
  }
  if (isSuperAdmin) {
    selfAliases.add('super_admin_hq')
  }

  const selfMatch = parts.find(p => selfAliases.has(p))
  if (!selfMatch) {
    return { allowed: false, clinicId }
  }

  const otherId = parts[0] === selfMatch ? parts[1] : parts[0]
  if (otherId.startsWith('clinic_admin_')) {
    const targetClinicId = otherId.slice('clinic_admin_'.length)
    if (!isSuperAdmin && (!clinicId || targetClinicId !== clinicId)) {
      return { allowed: false, clinicId }
    }
  }
  if (otherId.startsWith('clinic_') && !otherId.startsWith('clinic_admin_')) {
    const targetClinicId = otherId.slice('clinic_'.length)
    if (!isSuperAdmin && (!clinicId || targetClinicId !== clinicId)) {
      return { allowed: false, clinicId }
    }
  }

  // Ensure the other party is an allowed contact (or belongs to the same clinic for clinic_admin_ channel)
  const { contacts } = await buildScopedContactsForUser(req)
  const allowedTargetIds = new Set(contacts.map(c => String(c.targetId)))
  if (!allowedTargetIds.has(String(otherId)) && !selfAliases.has(String(otherId))) {
    return { allowed: false, clinicId }
  }

  return { allowed: true, clinicId, selfId: selfMatch, otherId }
}

// Get dynamic scoped contacts for the logged-in user based on Role & Clinic
const getChatContacts = async (req, res, next) => {
  try {
    await initChatTable()
    const currentUserId = req.user.id
    const { contacts } = await buildScopedContactsForUser(req)

    // Attach conversation IDs and load latest message snippet from MySQL table
    const contactListWithMeta = await Promise.all(
      contacts.map(async (c) => {
        const convId = getConversationId(currentUserId, c.targetId)
        let lastMsg = null
        let unreadCount = 0

        try {
          const rows = await prisma.$queryRawUnsafe(`
            SELECT * FROM \`live_chat_messages\`
            WHERE \`conversationId\` = ?
            ORDER BY \`createdAt\` DESC
            LIMIT 1
          `, convId)

          if (rows && rows.length > 0) {
            lastMsg = rows[0]
          }

          const unreadRows = await prisma.$queryRawUnsafe(`
            SELECT COUNT(*) as count FROM \`live_chat_messages\`
            WHERE \`conversationId\` = ? AND \`recipientId\` = ? AND \`isRead\` = 0
          `, convId, currentUserId)

          if (unreadRows && unreadRows.length > 0) {
            unreadCount = Number(unreadRows[0].count) || 0
          }
        } catch (e) {
          // fallback
        }

        return {
          ...c,
          conversationId: convId,
          lastMessage: lastMsg ? {
            text: lastMsg.text,
            time: new Date(lastMsg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            senderName: lastMsg.senderName,
            isSelf: lastMsg.senderId === currentUserId
          } : null,
          unreadCount
        }
      })
    )

    res.json({ success: true, data: contactListWithMeta })
  } catch (err) {
    next(err)
  }
}

// Get all messages for a specific conversation ID
const getConversationMessages = async (req, res, next) => {
  try {
    await initChatTable()
    const { conversationId } = req.params
    if (!conversationId) {
      return res.status(400).json({ success: false, message: 'Conversation ID required' })
    }

    const access = await verifyConversationAccess(req, conversationId)
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: you are not a participant of this conversation' })
    }

    const parts = conversationId.split('__')
    let messages = []
    if (parts.length === 2) {
      messages = await prisma.$queryRawUnsafe(`
        SELECT * FROM \`live_chat_messages\`
        WHERE \`conversationId\` = ? 
           OR \`conversationId\` = ?
           OR (\`senderId\` = ? AND \`recipientId\` = ?)
           OR (\`senderId\` = ? AND \`recipientId\` = ?)
        ORDER BY \`createdAt\` ASC
      `, conversationId, `${parts[1]}__${parts[0]}`, parts[0], parts[1], parts[1], parts[0])
    } else {
      messages = await prisma.$queryRawUnsafe(`
        SELECT * FROM \`live_chat_messages\`
        WHERE \`conversationId\` = ?
        ORDER BY \`createdAt\` ASC
      `, conversationId)
    }

    const formatted = (messages || []).map(m => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderName: m.senderName,
      senderRole: m.senderRole,
      recipientId: m.recipientId,
      recipientName: m.recipientName,
      recipientRole: m.recipientRole,
      text: m.text,
      attachments: typeof m.attachments === 'string' ? JSON.parse(m.attachments || '[]') : m.attachments,
      isRead: Boolean(m.isRead),
      createdAt: m.createdAt,
      time: new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: new Date(m.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
    }))

    res.json({ success: true, data: formatted })
  } catch (err) {
    next(err)
  }
}

// Send a new Live Chat Message and broadcast real-time socket events
const sendLiveChatMessage = async (req, res, next) => {
  try {
    await initChatTable()
    const { conversationId, recipientId, recipientName, recipientRole, text, attachments } = req.body
    const user = req.user

    if (!text && (!attachments || attachments.length === 0)) {
      return res.status(400).json({ success: false, message: 'Message text or attachment required' })
    }

    const { contacts, clinicId } = await buildScopedContactsForUser(req)
    const allowedTargetIds = new Set(contacts.map(c => String(c.targetId)))

    let targetRecipientId = recipientId ? String(recipientId).trim() : null
    let convId = null

    if (conversationId) {
      const access = await verifyConversationAccess(req, conversationId)
      if (!access.allowed) {
        return res.status(403).json({ success: false, message: 'Forbidden: you are not a participant of this conversation' })
      }
      if (targetRecipientId && targetRecipientId !== access.otherId) {
        return res.status(403).json({ success: false, message: 'Forbidden: recipient does not match conversation participants' })
      }
      targetRecipientId = targetRecipientId || access.otherId
      convId = getConversationId(access.selfId, access.otherId)
    } else {
      if (!targetRecipientId || !allowedTargetIds.has(targetRecipientId)) {
        return res.status(403).json({ success: false, message: 'Forbidden: recipient is not an allowed contact' })
      }
      convId = getConversationId(user.id, targetRecipientId)
    }

    if (!targetRecipientId || !allowedTargetIds.has(targetRecipientId)) {
      return res.status(403).json({ success: false, message: 'Forbidden: recipient is not an allowed contact' })
    }

    const msgId = `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`
    const attachmentsJson = JSON.stringify(attachments || [])

    await prisma.$executeRawUnsafe(`
      INSERT INTO \`live_chat_messages\` (
        \`id\`, \`conversationId\`, \`senderId\`, \`senderName\`, \`senderRole\`,
        \`recipientId\`, \`recipientName\`, \`recipientRole\`, \`clinicId\`,
        \`text\`, \`attachments\`, \`isRead\`, \`createdAt\`, \`updatedAt\`
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NOW(3), NOW(3))
    `,
      msgId,
      convId,
      user.id,
      user.name || 'User',
      user.role || 'USER',
      targetRecipientId,
      recipientName || null,
      recipientRole || null,
      clinicId || null,
      text || '',
      attachmentsJson
    )

    const newMsg = {
      id: msgId,
      conversationId: convId,
      senderId: user.id,
      senderName: user.name || 'User',
      senderRole: user.role || 'USER',
      recipientId: targetRecipientId,
      recipientName,
      recipientRole,
      clinicId: clinicId || null,
      text: text || '',
      attachments: attachments || [],
      isRead: false,
      createdAt: new Date().toISOString(),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      date: 'Today'
    }

    // 1. Broadcast real-time message to conversation room
    emitEvent('chat:message', newMsg, convId)

    // 2. Broadcast direct push notification to recipient and sender rooms
    const recipientRooms = targetRecipientId.startsWith('clinic_admin_') && clinicId
      ? [`room:clinic_${clinicId}_role_CLINIC_ADMIN`]
      : [`room:user_${targetRecipientId}`]

    emitEvent('chat:incoming', newMsg, recipientRooms)
    emitEvent('notification:new', {
      title: `💬 New Message from ${user.name || 'User'}`,
      message: text?.slice(0, 100) || 'Sent attachment',
      target: recipientRole || 'ALL'
    }, recipientRooms)
    emitEvent('chat:incoming', newMsg, `room:user_${user.id}`)

    res.json({ success: true, data: newMsg })
  } catch (err) {
    next(err)
  }
}

// Mark messages as read in a conversation
const markMessagesAsRead = async (req, res, next) => {
  try {
    await initChatTable()
    const { conversationId } = req.params
    const currentUserId = req.user.id

    const access = await verifyConversationAccess(req, conversationId)
    if (!access.allowed) {
      return res.status(403).json({ success: false, message: 'Forbidden: you are not a participant of this conversation' })
    }

    await prisma.$executeRawUnsafe(`
      UPDATE \`live_chat_messages\`
      SET \`isRead\` = 1
      WHERE \`conversationId\` = ? AND (\`recipientId\` = ? OR \`recipientId\` = ?)
    `, conversationId, currentUserId, access.selfId)

    emitEvent('chat:read', { conversationId, readBy: currentUserId }, conversationId)
    res.json({ success: true, message: 'Messages marked as read' })
  } catch (err) {
    next(err)
  }
}

// Recall / Undo / Delete a sent chat message
const recallLiveChatMessage = async (req, res, next) => {
  try {
    await initChatTable()
    const { id } = req.params
    const user = req.user

    if (!id) {
      return res.status(400).json({ success: false, message: 'Message ID is required' })
    }

    const rows = await prisma.$queryRawUnsafe(`
      SELECT * FROM \`live_chat_messages\` WHERE \`id\` = ? LIMIT 1
    `, id)

    if (!rows || rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Message not found' })
    }

    const msg = rows[0]

    // Verify sender ownership or clinic-scoped administrative permission
    const { isSuperAdmin, isClinicAdmin } = getRoleFlags(user.role)
    const userClinicId = await resolveClinicIdFromReq(req)

    if (isSuperAdmin) {
      // Platform super admin allowed
    } else if (isClinicAdmin) {
      if (!msg.clinicId || !userClinicId || msg.clinicId !== userClinicId) {
        return res.status(403).json({ success: false, message: 'Forbidden: clinic admins may only recall messages within their own clinic' })
      }
    } else if (msg.senderId !== user.id) {
      return res.status(403).json({ success: false, message: 'You can only recall your own messages' })
    }

    // Delete message from database table
    await prisma.$executeRawUnsafe(`
      DELETE FROM \`live_chat_messages\` WHERE \`id\` = ?
    `, id)

    const payload = {
      messageId: id,
      conversationId: msg.conversationId,
      senderId: msg.senderId,
      recalledBy: user.id,
      recalledByName: user.name || 'User'
    }

    // Real-time broadcast recall event to room and participants
    emitEvent('chat:recalled', payload, msg.conversationId)
    if (msg.recipientId) {
      emitEvent('chat:recalled', payload, `room:user_${msg.recipientId}`)
    }
    emitEvent('chat:recalled', payload, `room:user_${user.id}`)

    res.json({ success: true, message: 'Message recalled successfully', data: payload })
  } catch (err) {
    next(err)
  }
}

module.exports = {
  getChatContacts,
  getConversationMessages,
  sendLiveChatMessage,
  markMessagesAsRead,
  recallLiveChatMessage
}
