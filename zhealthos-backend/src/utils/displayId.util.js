const prisma = require('../config/db')

const DEFAULT_MAX_SEQUENTIAL = 999999999

/**
 * Extract the highest numeric suffix for a given prefix using numeric comparison.
 * Ignores non-matching formats and timestamp-like numbers (>= 1e9) so random/time-based
 * audit or legacy IDs do not hijack sequential numbering.
 */
const extractMaxDisplayNumber = (rows, prefix, field = 'displayId', options = {}) => {
  const { maxSequential = DEFAULT_MAX_SEQUENTIAL } = options
  const escapedPrefix = String(prefix).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const regex = new RegExp(`^${escapedPrefix}-(\\d+)$`)
  let maxNum = 0

  for (const row of rows || []) {
    const val = row?.[field]
    if (typeof val !== 'string') continue
    const match = val.match(regex)
    if (!match) continue
    const num = Number(match[1])
    if (!Number.isSafeInteger(num) || num < 0 || num > maxSequential) continue
    if (num > maxNum) maxNum = num
  }

  return maxNum
}

const isDisplayIdConflict = (err, field = 'displayId') => {
  if (err?.code !== 'P2002') return false
  const target = Array.isArray(err?.meta?.target)
    ? err.meta.target.join(',')
    : String(err?.meta?.target || '')
  if (!target) return true
  const lower = target.toLowerCase()
  return lower.includes(String(field).toLowerCase()) || lower.includes('displayid')
}

/**
 * Generate next sequential displayId using the highest existing numeric suffix for the prefix.
 */
const generateDisplayId = async (modelName, prefix, options = {}) => {
  const {
    padLength = 6,
    client = prisma,
    field = 'displayId',
    offset = 0,
    maxSequential = DEFAULT_MAX_SEQUENTIAL,
  } = options

  try {
    const rows = await client[modelName].findMany({
      where: { [field]: { startsWith: `${prefix}-` } },
      select: { [field]: true },
    })
    const maxNum = extractMaxDisplayNumber(rows, prefix, field, { maxSequential })
    const nextNumber = maxNum + 1 + offset
    return `${prefix}-${String(nextNumber).padStart(padLength, '0')}`
  } catch (err) {
    const random = Math.floor(100000 + Math.random() * 900000)
    return `${prefix}-${String(random).padStart(padLength, '0')}`
  }
}

/**
 * Create a record with a sequential displayId and retry on Prisma P2002 displayId conflicts.
 */
const createWithDisplayId = async ({
  modelName,
  prefix,
  padLength = 6,
  client = prisma,
  field = 'displayId',
  maxRetries = 5,
  maxSequential = DEFAULT_MAX_SEQUENTIAL,
  include,
  buildData,
}) => {
  let lastErr
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const displayId = await generateDisplayId(modelName, prefix, {
      padLength,
      client,
      field,
      offset: attempt,
      maxSequential,
    })
    const data = await buildData(displayId, attempt)
    try {
      return await client[modelName].create({
        data,
        ...(include ? { include } : {}),
      })
    } catch (err) {
      if (isDisplayIdConflict(err, field) && attempt < maxRetries - 1) {
        lastErr = err
        continue
      }
      throw err
    }
  }
  throw lastErr
}

module.exports = {
  generateDisplayId,
  createWithDisplayId,
  extractMaxDisplayNumber,
  isDisplayIdConflict,
}
