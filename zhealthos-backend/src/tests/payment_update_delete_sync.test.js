const test = require('node:test')
const assert = require('node:assert/strict')
const {
  sanitizePaymentUpdatePayload,
  updatePaymentWithInvoiceSync,
  deletePaymentWithInvoiceSync,
} = require('../utils/paymentInvoiceSync')

function createMockPrisma({ invoices = [], payments = [] } = {}) {
  const state = {
    invoices: invoices.map((i) => ({ ...i })),
    payments: payments.map((p) => ({ ...p })),
    rawQueries: [],
  }

  const makeTx = () => ({
    $queryRawUnsafe: async (sql, ...params) => {
      state.rawQueries.push({ sql, params })
      assert.ok(sql.includes('FOR UPDATE'), 'Invoice query must use FOR UPDATE lock')
      if (params.length === 4) {
        const [clinicId, r1, r2, r3] = params
        return state.invoices.filter(
          (i) => i.clinicId === clinicId && (i.id === r1 || i.displayId === r2 || i.invoiceNumber === r3)
        )
      }
      const [r1, r2, r3] = params
      return state.invoices.filter(
        (i) => i.clinicId == null && (i.id === r1 || i.displayId === r2 || i.invoiceNumber === r3)
      )
    },
    payment: {
      findMany: async ({ where }) => {
        const refs = where.invoiceReference?.in || []
        return state.payments.filter(
          (p) => (p.clinicId ?? null) === (where.clinicId ?? null) && refs.includes(p.invoiceReference)
        )
      },
      update: async ({ where, data }) => {
        const idx = state.payments.findIndex((p) => p.id === where.id)
        if (idx === -1) throw new Error('Payment not found in mock')
        state.payments[idx] = { ...state.payments[idx], ...data }
        return state.payments[idx]
      },
      delete: async ({ where }) => {
        const idx = state.payments.findIndex((p) => p.id === where.id)
        if (idx === -1) throw new Error('Payment not found in mock')
        const [removed] = state.payments.splice(idx, 1)
        return removed
      },
    },
    invoice: {
      update: async ({ where, data }) => {
        const idx = state.invoices.findIndex((i) => i.id === where.id)
        if (idx === -1) throw new Error('Invoice not found in mock')
        state.invoices[idx] = { ...state.invoices[idx], ...data }
        return state.invoices[idx]
      },
    },
  })

  const prisma = {
    $transaction: async (fn) => {
      // Snapshot for rollback on error
      const snapInvoices = state.invoices.map((i) => ({ ...i }))
      const snapPayments = state.payments.map((p) => ({ ...p }))
      try {
        return await fn(makeTx())
      } catch (err) {
        state.invoices = snapInvoices
        state.payments = snapPayments
        throw err
      }
    },
  }

  return { prisma, getState: () => state }
}

test('sanitizePaymentUpdatePayload keeps only whitelisted fields and rejects invalid/zero/negative amounts', () => {
  const cleaned = sanitizePaymentUpdatePayload({
    id: 'evil-id',
    clinicId: 'evil-clinic',
    receiptNumber: 'RCPT-999',
    amount: '150.5',
    paymentDate: '2026-12-28',
    paymentMethod: 'Card',
    invoiceReference: 'INV-000001',
    status: 'Successful (Paid)',
    clientName: 'Alice',
  })

  assert.deepEqual(cleaned, {
    amount: 150.5,
    paymentDate: '2026-12-28',
    paymentMethod: 'Card',
    invoiceReference: 'INV-000001',
    status: 'Successful (Paid)',
    clientName: 'Alice',
  })

  for (const bad of [0, -25, 'abc', NaN, null]) {
    assert.throws(
      () => sanitizePaymentUpdatePayload({ amount: bad }),
      (err) => err.statusCode === 400
    )
  }
})

test('updatePaymentWithInvoiceSync locks invoice with FOR UPDATE and updates due & status', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [
      { id: 'inv-1', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c1', amount: 200, due: 100, status: 'Partially Paid' },
    ],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 100 },
    ],
  })

  await updatePaymentWithInvoiceSync(prisma, getState().payments[0], { amount: 200 })
  assert.equal(getState().invoices[0].due, 0)
  assert.equal(getState().invoices[0].status, 'Paid')
  assert.equal(getState().rawQueries.length, 1)
})

test('updatePaymentWithInvoiceSync rejects overpayment with 400 and rolls back', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [
      { id: 'inv-1', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c1', amount: 200, due: 100, status: 'Partially Paid' },
    ],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 100 },
    ],
  })

  await assert.rejects(
    () => updatePaymentWithInvoiceSync(prisma, getState().payments[0], { amount: 250 }),
    (err) => err.statusCode === 400
  )
  // Rolled back
  assert.equal(getState().payments[0].amount, 100)
  assert.equal(getState().invoices[0].due, 100)
})

test('updatePaymentWithInvoiceSync recalculates both old and new invoice when invoiceReference changes', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [
      { id: 'inv-1', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c1', amount: 200, due: 0, status: 'Paid' },
      { id: 'inv-2', displayId: 'INV-000002', invoiceNumber: 'INV-000002', clinicId: 'c1', amount: 300, due: 300, status: 'Unpaid' },
    ],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 200 },
    ],
  })

  await updatePaymentWithInvoiceSync(prisma, getState().payments[0], { invoiceReference: 'INV-000002' })
  assert.equal(getState().invoices[0].due, 200)
  assert.equal(getState().invoices[0].status, 'Unpaid')
  assert.equal(getState().invoices[1].due, 100)
  assert.equal(getState().invoices[1].status, 'Partially Paid')
})

test('updatePaymentWithInvoiceSync does not modify Cancelled invoices', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [
      { id: 'inv-1', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c1', amount: 200, due: 200, status: 'Cancelled' },
    ],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 50 },
    ],
  })

  await updatePaymentWithInvoiceSync(prisma, getState().payments[0], { amount: 100 })
  assert.equal(getState().invoices[0].status, 'Cancelled')
  assert.equal(getState().invoices[0].due, 200)
})

test('deletePaymentWithInvoiceSync recalculates remaining payments and skips cross-clinic invoices', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [
      { id: 'inv-1', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c1', amount: 200, due: 0, status: 'Paid' },
      { id: 'inv-other', displayId: 'INV-000001', invoiceNumber: 'INV-000001', clinicId: 'c2', amount: 200, due: 0, status: 'Paid' },
    ],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 120 },
      { id: 'pay-2', clinicId: 'c1', invoiceReference: 'INV-000001', amount: 80 },
    ],
  })

  await deletePaymentWithInvoiceSync(prisma, getState().payments[1])
  assert.equal(getState().payments.length, 1)
  assert.equal(getState().invoices[0].due, 80)
  assert.equal(getState().invoices[0].status, 'Partially Paid')
  // Clinic c2 untouched
  assert.equal(getState().invoices[1].due, 0)
  assert.equal(getState().invoices[1].status, 'Paid')
})

test('updatePaymentWithInvoiceSync and deletePaymentWithInvoiceSync allow payments without a linked invoice', async () => {
  const { prisma, getState } = createMockPrisma({
    invoices: [],
    payments: [
      { id: 'pay-1', clinicId: 'c1', invoiceReference: null, amount: 50 },
    ],
  })

  const updated = await updatePaymentWithInvoiceSync(prisma, getState().payments[0], { amount: 75 })
  assert.equal(updated.amount, 75)
  await deletePaymentWithInvoiceSync(prisma, updated)
  assert.equal(getState().payments.length, 0)
})
