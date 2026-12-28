/**
 * READ-ONLY diagnostic script to report orphaned or null clinicId values across
 * every Prisma model with `clinicId` and `users.profileData.clinicId`.
 *
 * Does NOT modify any database rows.
 *
 * Usage:
 *   node scripts/audit-orphaned-clinic-ids.js
 */
require('dotenv').config()
const fs = require('fs')
const path = require('path')
const prisma = require('../src/config/db')

function parseSchemaModelsWithClinicId(schemaPath) {
  const content = fs.readFileSync(schemaPath, 'utf8')
  const models = []
  let current = null

  for (const line of content.split(/\r?\n/)) {
    const modelMatch = line.match(/^model\s+(\w+)\s+\{/)
    if (modelMatch) {
      current = { name: modelMatch[1], fields: new Set() }
      continue
    }
    if (!current) continue
    const fieldMatch = line.match(/^\s*([a-zA-Z0-9_]+)\s+/)
    if (fieldMatch && !line.trim().startsWith('@@')) {
      current.fields.add(fieldMatch[1])
    }
    if (/^\s*\}/.test(line)) {
      if (current.fields.has('clinicId')) {
        models.push(current)
      }
      current = null
    }
  }
  return models
}

function toPrismaDelegateName(modelName) {
  return modelName.charAt(0).toLowerCase() + modelName.slice(1)
}

function extractClinicCluesFromSqlDump(sqlPath, targetIds) {
  const found = new Map()
  if (!fs.existsSync(sqlPath) || targetIds.size === 0) return found
  try {
    const content = fs.readFileSync(sqlPath, 'utf8')
    for (const id of targetIds) {
      if (!id || id === 'NULL') continue
      const idx = content.indexOf(id)
      if (idx !== -1) {
        const start = Math.max(0, idx - 40)
        const end = Math.min(content.length, idx + 260)
        const snippet = content.slice(start, end).replace(/\s+/g, ' ').trim()
        found.set(id, snippet)
      }
    }
  } catch (err) {
    console.warn(`Could not scan ${sqlPath}: ${err.message}`)
  }
  return found
}

function pickClueSummary(row) {
  const keys = [
    'displayId',
    'invoiceNumber',
    'clinicName',
    'name',
    'fullName',
    'patientName',
    'practitionerName',
    'email',
    'title',
    'userId',
    'date',
  ]
  const parts = []
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
      parts.push(`${k}=${String(row[k]).slice(0, 40)}`)
    }
  }
  return parts.slice(0, 5).join(', ')
}

function suggestAction(groupKey, groupRows, dumpHits, existingClinics) {
  if (groupKey === 'NULL') {
    const hasLinkedUser = groupRows.some((r) => r.userId)
    if (hasLinkedUser) {
      return 'REASSIGN (check linked userId/email to bind clinicId, or ARCHIVE if test data)'
    }
    return 'ARCHIVE or REASSIGN (null clinicId; verify if platform-wide or test data)'
  }

  if (dumpHits.has(groupKey)) {
    return 'RESTORE CLINIC (original clinicId found in SQL backup dump) or REASSIGN to active clinic'
  }

  const clueNames = new Set(
    groupRows
      .map((r) => (r.clinicName || '').trim().toLowerCase())
      .filter(Boolean)
  )
  for (const c of existingClinics) {
    if (clueNames.has((c.name || '').trim().toLowerCase())) {
      return `REASSIGN to existing clinic "${c.name}" (${c.id})`
    }
  }

  return 'ARCHIVE or REASSIGN (clinicId missing from clinics & SQL dumps; likely deleted test clinic)'
}

async function main() {
  console.log('=== READ-ONLY Orphaned clinicId Audit ===\n')

  const clinics = await prisma.clinic.findMany({
    select: { id: true, displayId: true, name: true, email: true, status: true, createdAt: true },
  })
  const clinicMap = new Map(clinics.map((c) => [c.id, c]))
  console.log(`Existing clinics in DB: ${clinics.length}`)
  for (const c of clinics) {
    console.log(`  - ${c.id} | ${c.displayId || 'N/A'} | ${c.name} (${c.status})`)
  }
  console.log('')

  const schemaPath = path.join(__dirname, '../prisma/schema.prisma')
  const modelsWithClinicId = parseSchemaModelsWithClinicId(schemaPath)

  const missingIdsSet = new Set()
  const tableReports = []

  const clueFields = [
    'id',
    'clinicId',
    'displayId',
    'invoiceNumber',
    'clinicName',
    'name',
    'fullName',
    'patientName',
    'practitionerName',
    'email',
    'title',
    'userId',
    'date',
    'createdAt',
  ]

  for (const model of modelsWithClinicId) {
    const delegateName = toPrismaDelegateName(model.name)
    const delegate = prisma[delegateName]
    if (!delegate || typeof delegate.findMany !== 'function') continue

    const select = {}
    for (const f of clueFields) {
      if (model.fields.has(f)) select[f] = true
    }

    const rows = await delegate.findMany({ select })
    const orphaned = rows.filter((r) => !r.clinicId || !clinicMap.has(r.clinicId))
    if (orphaned.length === 0) continue

    const groups = new Map()
    for (const r of orphaned) {
      const key = r.clinicId || 'NULL'
      if (key !== 'NULL') missingIdsSet.add(key)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(r)
    }

    tableReports.push({ table: model.name, totalRows: rows.length, orphanedCount: orphaned.length, groups })
  }

  // Also check users.profileData.clinicId
  const users = await prisma.user.findMany({
    select: { id: true, displayId: true, name: true, email: true, role: true, status: true, profileData: true, createdAt: true },
  })
  const userOrphanGroups = new Map()
  let userOrphanCount = 0
  for (const u of users) {
    const role = String(u.role || '').toUpperCase()
    const pdClinicId = u.profileData && typeof u.profileData === 'object' ? u.profileData.clinicId : undefined
    if (pdClinicId && !clinicMap.has(pdClinicId)) {
      userOrphanCount += 1
      missingIdsSet.add(pdClinicId)
      if (!userOrphanGroups.has(pdClinicId)) userOrphanGroups.set(pdClinicId, [])
      userOrphanGroups.get(pdClinicId).push(u)
    } else if (['CLINIC_ADMIN', 'PRACTITIONER', 'PATIENT'].includes(role) && !pdClinicId) {
      userOrphanCount += 1
      if (!userOrphanGroups.has('NULL')) userOrphanGroups.set('NULL', [])
      userOrphanGroups.get('NULL').push(u)
    }
  }
  if (userOrphanCount > 0) {
    tableReports.push({
      table: 'User (profileData.clinicId)',
      totalRows: users.length,
      orphanedCount: userOrphanCount,
      groups: userOrphanGroups,
    })
  }

  // Scan SQL dumps for clues on missing clinicIds
  const backupSqlPath = path.join(__dirname, '../database_backup.sql')
  const rootSqlPath = path.join(__dirname, '../../zhealthos-db.sql')
  const backupHits = extractClinicCluesFromSqlDump(backupSqlPath, missingIdsSet)
  const rootDumpHits = extractClinicCluesFromSqlDump(rootSqlPath, missingIdsSet)

  if (tableReports.length === 0) {
    console.log('No orphaned or null clinicId records found!')
    return
  }

  for (const rep of tableReports) {
    console.log(`--- ${rep.table} (${rep.orphanedCount} / ${rep.totalRows} orphaned/null) ---`)
    for (const [key, groupRows] of rep.groups.entries()) {
      const dates = groupRows
        .map((r) => r.createdAt)
        .filter(Boolean)
        .map((d) => new Date(d).toISOString().split('T')[0])
        .sort()
      const dateRange = dates.length > 0 ? `${dates[0]} .. ${dates[dates.length - 1]}` : 'unknown'
      const samples = groupRows.slice(0, 3).map(pickClueSummary).filter(Boolean)
      const dumpClue = backupHits.get(key) || rootDumpHits.get(key)
      const suggestion = suggestAction(key, groupRows, dumpClue ? new Set([key]) : new Set(), clinics)

      console.log(`  clinicId=${key} | count=${groupRows.length} | dates=${dateRange}`)
      if (samples.length > 0) {
        console.log(`    samples: ${samples.join(' ; ')}`)
      }
      if (dumpClue) {
        console.log(`    SQL dump match: ${dumpClue.slice(0, 180)}`)
      }
      console.log(`    suggestion: ${suggestion}`)
    }
    console.log('')
  }
}

main()
  .catch((err) => {
    console.error('Audit script failed:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
