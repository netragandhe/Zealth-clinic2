import React, { useState, useEffect } from 'react'
import { Card, Table, Tag, Button, Spin, Empty, Alert } from 'antd'
import { DownloadOutlined, DollarOutlined } from '@ant-design/icons'
import { toast } from 'react-hot-toast'
import api from '../../../../api/axios'
import { getInvoiceOutstandingBalance, downloadReceiptPdf } from '../../../../utils/invoiceUtils'

export default function PatientPayments() {
  const [loading, setLoading] = useState(false)
  const [invoicesList, setInvoicesList] = useState([])
  const [searchTerm] = useState('')
  const [statusFilter] = useState('ALL')

  const fetchInvoices = async () => {
    setLoading(true)
    try {
      const res = await api.get('/api/patient/invoices', {
        params: { search: searchTerm, status: statusFilter }
      })
      if (res.data?.success && Array.isArray(res.data.data)) {
        setInvoicesList(res.data.data)
      }
    } catch (err) {
      console.warn('Invoices API fetch fallback notice:', err?.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchInvoices()
  }, [searchTerm, statusFilter])

  const generatePDFReceipt = (record) => {
    try {
      if (!record || !record.id) {
        toast.error('Invalid invoice record: missing invoice details')
        return
      }
      downloadReceiptPdf(record)
      toast.success(`Receipt for ${record.id} downloaded successfully!`)
    } catch (err) {
      console.error('PDF Generation Error:', err)
      toast.error(err?.message || 'Failed to generate PDF receipt')
    }
  }

  return (
    <div className="space-y-6">
      {/* Overview header */}
      <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-808 dark:text-white m-0">Invoices & Payments Ledger</h2>
            <p className="text-slate-400 dark:text-slate-500 text-[10px] mt-0.5 font-semibold">
              Review clinic service invoices and download clinical receipt statements. Online payment is unavailable; please pay at the clinic.
            </p>
          </div>
          <Tag color="purple" className="rounded-full border-none font-bold text-[10px] px-3.5 py-1 uppercase">
            <DollarOutlined className="mr-1" />
            Pay at Clinic
          </Tag>
        </div>
      </Card>

      <Alert
        type="info"
        showIcon
        message="Online payment is unavailable. Please pay at the clinic."
        className="rounded-2xl text-xs font-semibold"
      />

      {/* Invoice Ledger Card (Responsive: Table for Desktop, Cards for Mobile) */}
      <Card
        className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden bg-white dark:bg-slate-900"
        title={<span className="font-extrabold text-xs text-slate-700 dark:text-slate-350">Clinic Invoices & Receipts</span>}
        style={{ marginTop: '24px' }}
      >
        {loading ? (
          <div className="text-center py-8">
            <Spin description="Loading invoices..." />
          </div>
        ) : invoicesList.length === 0 ? (
          <Empty description="No invoices found." />
        ) : (
          <>
            {/* Desktop Table View */}
            <div className="hidden md:block">
              <Table
                dataSource={invoicesList}
                rowKey={(r) => r.id || r.key}
                pagination={false}
                scroll={{ x: 700 }}
                className="border-none"
                columns={[
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Invoice ID</span>,
                    dataIndex: 'id',
                    render: (t) => <span className="font-mono text-xs text-slate-600 dark:text-slate-400 font-bold">{t}</span>
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Clinic Service</span>,
                    render: (_, rec) => (
                      <div>
                        <span className="font-bold text-slate-800 dark:text-slate-200 text-xs block">{rec.service}</span>
                        <span className="text-[9px] text-slate-450 dark:text-slate-500 block mt-0.5">Practitioner: {rec.practitioner}</span>
                      </div>
                    )
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Due Date</span>,
                    dataIndex: 'due',
                    render: (d) => <span className="text-slate-500 font-semibold text-xs">{d}</span>
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Insurance Claim</span>,
                    render: (_, rec) => {
                      const claim = rec.claims && rec.claims.length > 0 ? rec.claims[0] : null
                      return claim ? (
                        <Tag color="purple" className="rounded-full border-none font-bold text-[9px] px-2.5 py-0.5">
                          {claim.id} ({claim.funding || 'NDIS'})
                        </Tag>
                      ) : (
                        <span className="text-slate-400 text-xs italic">—</span>
                      )
                    }
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Original Total</span>,
                    dataIndex: 'amount',
                    render: (a) => <span className="font-semibold text-slate-600 dark:text-slate-400 text-xs">${Number(a || 0).toFixed(2)}</span>
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Outstanding Total</span>,
                    render: (_, rec) => {
                      const bal = getInvoiceOutstandingBalance(rec)
                      return (
                        <span className={`font-extrabold text-xs ${bal > 0 ? 'text-[#8C4BFF]' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          ${bal.toFixed(2)}
                        </span>
                      )
                    }
                  },
                  {
                    title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Status</span>,
                    dataIndex: 'status',
                    render: (s) => (
                      <Tag color={s === 'Paid' ? 'success' : s === 'Unpaid' ? 'warning' : 'processing'} className="rounded-full border-none font-bold text-[9px] px-2.5 py-0.5">
                        {s}
                      </Tag>
                    )
                  },
                  {
                    title: '',
                    key: 'action',
                    align: 'right',
                    render: (_, record) => {
                      const bal = getInvoiceOutstandingBalance(record)
                      return bal > 0 && record.status !== 'Paid' ? (
                        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          Online payment unavailable — please pay at the clinic
                        </span>
                      ) : (
                        <Button
                          size="small"
                          icon={<DownloadOutlined />}
                          className="rounded-lg text-[10px] font-semibold h-8 dark:bg-slate-905 dark:border-slate-800"
                          onClick={() => generatePDFReceipt(record)}
                        >
                          Receipt
                        </Button>
                      )
                    }
                  }
                ]}
              />
            </div>

            {/* Mobile Card View */}
            <div className="block md:hidden space-y-3">
              {invoicesList.map(rec => {
                const bal = getInvoiceOutstandingBalance(rec)
                const isPayable = bal > 0 && rec.status !== 'Paid'
                const claim = rec.claims && rec.claims.length > 0 ? rec.claims[0] : null

                return (
                  <div key={rec.id} className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 rounded-xl space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="font-mono text-xs font-bold text-slate-700 dark:text-slate-300 block">{rec.id}</span>
                        <span className="font-bold text-xs text-slate-800 dark:text-slate-200 block mt-0.5">{rec.service}</span>
                        <span className="text-[10px] text-slate-400 block">Practitioner: {rec.practitioner}</span>
                      </div>
                      <Tag color={rec.status === 'Paid' ? 'success' : rec.status === 'Unpaid' ? 'warning' : 'processing'} className="rounded-full border-none font-bold text-[10px] px-2.5 py-0.5 m-0">
                        {rec.status}
                      </Tag>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs border-t border-b border-slate-100 dark:border-slate-800/80 py-2.5">
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase font-bold block">Due Date</span>
                        <span className="text-slate-600 dark:text-slate-300 font-semibold">{rec.due}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase font-bold block">Insurance Claim</span>
                        {claim ? (
                          <Tag color="purple" className="rounded-full border-none font-bold text-[9px] px-2 py-0.5 m-0">
                            {claim.id} ({claim.funding || 'NDIS'})
                          </Tag>
                        ) : (
                          <span className="text-slate-400 italic">—</span>
                        )}
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase font-bold block">Original Total</span>
                        <span className="text-slate-600 dark:text-slate-400 font-semibold">${Number(rec.amount || 0).toFixed(2)}</span>
                      </div>
                      <div>
                        <span className="text-[9px] text-slate-400 uppercase font-bold block">Outstanding Due</span>
                        <span className={`font-extrabold text-xs ${bal > 0 ? 'text-[#8C4BFF]' : 'text-emerald-600 dark:text-emerald-400'}`}>
                          ${bal.toFixed(2)}
                        </span>
                      </div>
                    </div>

                    <div>
                      {isPayable ? (
                        <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 text-center text-xs font-semibold text-slate-600 dark:text-slate-300">
                          Online payment is unavailable. Please pay at the clinic.
                        </div>
                      ) : (
                        <Button
                          block
                          icon={<DownloadOutlined />}
                          className="rounded-xl text-xs font-semibold h-9 dark:bg-slate-900 dark:border-slate-800"
                          onClick={() => generatePDFReceipt(rec)}
                        >
                          Download Receipt PDF
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
