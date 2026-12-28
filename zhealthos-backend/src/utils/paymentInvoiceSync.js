const ALLOWED_PAYMENT_UPDATE_FIELDS = [
  'amount',
  'paymentDate',
  'paymentMethod',
  'invoiceReference',
  'status',
  'clientName',
]

function createHttpError(statusCode, message) {
  const err = new Error(message)
  err.statusCode = statusCode
  return err
}

function sanitizePaymentUpdatePayload(body) {
  const data = {}
  for (const key of ALLOWED_PAYMENT_UPDATE_FIELDS) {
    if (body && body[key] !== undefined) {
      data[key] = body[key]
    }
  }
  if (data.amount !== undefined) {
    const parsed = Number(data.amount)
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw createHttpError(400, 'Payment amount must be a positive number greater than 0')
    }
    data.amount = parseFloat(parsed.toFixed(2))
  }
  return data
}

async function lockClinicInvoiceByRef(tx, clinicId, invoiceRef) {
  if (!invoiceRef || !String(invoiceRef).trim()) return null
  const ref = String(invoiceRef).trim()

  const rows = clinicId
    ? await tx.$queryRawUnsafe(
        'SELECT id, clinicId, amount, due, status, displayId, invoiceNumber FROM invoices WHERE clinicId = ? AND (id = ? OR displayId = ? OR invoiceNumber = ?) LIMIT 1 FOR UPDATE',
        clinicId,
        ref,
        ref,
        ref
      )
    : await tx.$queryRawUnsafe(
        'SELECT id, clinicId, amount, due, status, displayId, invoiceNumber FROM invoices WHERE clinicId IS NULL AND (id = ? OR displayId = ? OR invoiceNumber = ?) LIMIT 1 FOR UPDATE',
        ref,
        ref,
        ref
      )

  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null
}

async function recalculateLockedInvoice(tx, inv, { rejectOverpayment = false } = {}) {
  if (!inv) return null
  if (String(inv.status || '').toLowerCase() === 'cancelled') {
    return inv
  }

  const refValues = [inv.id, inv.displayId, inv.invoiceNumber].filter(Boolean)
  const linkedPayments = await tx.payment.findMany({
    where: {
      clinicId: inv.clinicId ?? null,
      invoiceReference: { in: refValues },
    },
    select: { id: true, amount: true },
  })

  const paidSum = parseFloat(
    linkedPayments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0).toFixed(2)
  )
  const invAmount = parseFloat(inv.amount) || 0

  if (rejectOverpayment && paidSum > invAmount + 0.001) {
    throw createHttpError(
      400,
      `Total payments ($${paidSum.toFixed(2)}) exceed invoice amount ($${invAmount.toFixed(2)})`
    )
  }

  const newDue = parseFloat(Math.max(0, invAmount - paidSum).toFixed(2))
  let newStatus = 'Unpaid'
  if (newDue <= 0.001) {
    newStatus = 'Paid'
  } else if (paidSum > 0.001) {
    newStatus = 'Partially Paid'
  }

  return tx.invoice.update({
    where: { id: inv.id },
    data: {
      due: newDue <= 0.001 ? 0 : newDue,
      status: newStatus,
    },
  })
}

async function updatePaymentWithInvoiceSync(prismaClient, existing, body) {
  const updateData = sanitizePaymentUpdatePayload(body)
  const clinicId = existing.clinicId || null
  const oldRef = existing.invoiceReference ? String(existing.invoiceReference).trim() : null
  const newRef =
    updateData.invoiceReference !== undefined
      ? (updateData.invoiceReference ? String(updateData.invoiceReference).trim() : null)
      : oldRef

  return prismaClient.$transaction(async (tx) => {
    const refsToLock = Array.from(new Set([oldRef, newRef].filter(Boolean))).sort()
    const lockedInvoices = []
    for (const ref of refsToLock) {
      const inv = await lockClinicInvoiceByRef(tx, clinicId, ref)
      if (inv && !lockedInvoices.some((x) => x.id === inv.id)) {
        lockedInvoices.push(inv)
      }
    }

    const updatedPayment = await tx.payment.update({
      where: { id: existing.id },
      data: updateData,
    })

    for (const inv of lockedInvoices) {
      const isNewTarget =
        newRef && [inv.id, inv.displayId, inv.invoiceNumber].filter(Boolean).includes(newRef)
      await recalculateLockedInvoice(tx, inv, { rejectOverpayment: Boolean(isNewTarget) })
    }

    return updatedPayment
  })
}

async function deletePaymentWithInvoiceSync(prismaClient, existing) {
  const clinicId = existing.clinicId || null
  const oldRef = existing.invoiceReference ? String(existing.invoiceReference).trim() : null

  return prismaClient.$transaction(async (tx) => {
    const lockedInv = oldRef ? await lockClinicInvoiceByRef(tx, clinicId, oldRef) : null

    await tx.payment.delete({
      where: { id: existing.id },
    })

    if (lockedInv) {
      await recalculateLockedInvoice(tx, lockedInv, { rejectOverpayment: false })
    }
  })
}

module.exports = {
  ALLOWED_PAYMENT_UPDATE_FIELDS,
  sanitizePaymentUpdatePayload,
  updatePaymentWithInvoiceSync,
  deletePaymentWithInvoiceSync,
}
