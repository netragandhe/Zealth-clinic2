/**
 * One-off maintenance script to normalize legacy Appointment startTime and endTime
 * values to 24-hour "HH:mm" format.
 *
 * Usage:
 *   node scripts/normalize-appointment-times.js          # Dry-run (default, no DB writes)
 *   node scripts/normalize-appointment-times.js --write  # Apply updates to DB
 */
require('dotenv').config()
const prisma = require('../src/config/db')
const { normalizeTimeTo24h } = require('../src/utils/appointmentTime.util')

const isWriteMode = process.argv.includes('--write')

async function main() {
  console.log(`Mode: ${isWriteMode ? 'WRITE (--write)' : 'DRY-RUN (no changes will be saved)'}`)

  const appointments = await prisma.appointment.findMany({
    select: {
      id: true,
      displayId: true,
      date: true,
      startTime: true,
      endTime: true,
    },
  })

  let unchanged = 0
  let invalidCount = 0
  const updates = []

  for (const appt of appointments) {
    const nextStart = appt.startTime ? normalizeTimeTo24h(appt.startTime) : null
    const nextEnd = appt.endTime ? normalizeTimeTo24h(appt.endTime) : null

    if ((appt.startTime && !nextStart) || (appt.endTime && !nextEnd)) {
      invalidCount += 1
      console.warn(
        `[SKIP INVALID] id=${appt.id} displayId=${appt.displayId || 'N/A'} startTime="${appt.startTime}" endTime="${appt.endTime}"`
      )
      continue
    }

    const startChanged = Boolean(nextStart && nextStart !== appt.startTime)
    const endChanged = Boolean(nextEnd && nextEnd !== appt.endTime)

    if (!startChanged && !endChanged) {
      unchanged += 1
      continue
    }

    const data = {}
    if (startChanged) data.startTime = nextStart
    if (endChanged) data.endTime = nextEnd

    updates.push({
      id: appt.id,
      displayId: appt.displayId,
      before: { startTime: appt.startTime, endTime: appt.endTime },
      after: data,
    })
  }

  console.log(`Scanned ${appointments.length} appointment(s): ${updates.length} to update, ${unchanged} already normalized, ${invalidCount} invalid/skipped.`)

  for (const item of updates) {
    console.log(
      `  ${item.displayId || item.id}: startTime "${item.before.startTime}" -> "${item.after.startTime || item.before.startTime}", endTime "${item.before.endTime}" -> "${item.after.endTime || item.before.endTime}"`
    )
    if (isWriteMode) {
      await prisma.appointment.update({
        where: { id: item.id },
        data: item.after,
      })
    }
  }

  if (!isWriteMode && updates.length > 0) {
    console.log('Dry-run complete. Re-run with --write to apply these updates.')
  } else if (isWriteMode) {
    console.log(`Updated ${updates.length} appointment(s).`)
  }
}

main()
  .catch((err) => {
    console.error('Failed to normalize appointment times:', err)
    process.exitCode = 1
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
