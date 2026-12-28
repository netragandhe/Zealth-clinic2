import React, { useState, useEffect } from 'react'
import { Card, Table, Tag, Button, Switch, Progress, Select, Input } from 'antd'
import {
  SyncOutlined,
  DatabaseOutlined,
  DollarOutlined,
  SafetyCertificateOutlined,
  FileTextOutlined,
  ClockCircleOutlined,
  UserOutlined,
  SlidersOutlined,
  CheckCircleOutlined,
  SearchOutlined
} from '@ant-design/icons'
import {
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar
} from 'recharts'
import { toast } from 'react-hot-toast'
import api from '../../../../api/axios'

export default function HeadAdminAISettings() {
  const [activeTab, setActiveTab] = useState('AI Governance')
  const [usageData, setUsageData] = useState(null)
  const [loadingUsage, setLoadingUsage] = useState(true)

  const fetchUsageData = async () => {
    try {
      setLoadingUsage(true)
      const res = await api.get('/api/super-admin/ai-usage')
      if (res?.data?.success && res.data.data) {
        setUsageData(res.data.data)
      }
    } catch (err) {
      console.error('Failed to load live AI usage metrics:', err?.message)
    } finally {
      setLoadingUsage(false)
    }
  }

  useEffect(() => {
    fetchUsageData()
  }, [])

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const aiTrendData = usageData?.monthlyTrend?.length
    ? usageData.monthlyTrend
    : months.map((name) => ({ name, requests: 0, cost: 0 }))

  const summary = usageData?.summary || {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    totalTokens: 0,
    avgTokensPerRequest: 0,
    totalEstimatedCostUsd: 0,
    consultationNotesCount: 0,
  }
  const providerConfigured = Boolean(usageData?.providerConfigured)
  const clinicUsage = usageData?.clinicUsage || []
  const userBreakdown = usageData?.userBreakdown || []
  const recentLogs = usageData?.recentLogs || []

  const promptCatalog = [
    { id: 'PR-2101', name: 'soap_summary_v3', feature: 'SOAP Notes', version: '3.2.1', owner: 'Clinical AI', status: 'Active' },
    { id: 'PR-2102', name: 'zealth_chat_v2', feature: 'AI Chat', version: '2.5.0', owner: 'AI Platform', status: providerConfigured ? 'Active' : 'Needs API Key' },
    { id: 'PR-2103', name: 'clinical_report_v1', feature: 'Report Generation', version: '1.8.3', owner: 'Clinical Reports', status: 'Active' },
    { id: 'PR-2104', name: 'patient_recovery_v1', feature: 'Patient Assistant', version: '1.4.0', owner: 'Patient Portal', status: 'Active' },
  ]

  const analyticsFeaturesData = usageData?.featureBreakdown?.length
    ? usageData.featureBreakdown
    : [{ name: 'No requests logged yet', requests: 0 }]

  const adoptionClinics = clinicUsage.map((c) => ({
    key: c.id,
    clinic: c.clinic,
    plan: c.plan,
    seats: `${c.aiUsageCount} / ${c.aiUsageLimit}`,
    adoption: c.utilizationPct,
    requests: `${c.loggedRequests} (${c.totalTokens.toLocaleString()} tok)`,
  }))

  const noteAuditLog = recentLogs.map((l) => ({
    id: l.id?.slice(0, 8).toUpperCase(),
    clinic: `${l.clinicName || 'Platform'} (${l.userName || 'User'})`,
    patient: l.patientId ? l.patientId.slice(0, 8) : '—',
    feature: l.feature,
    tokens: `${Number(l.promptTokens || 0)} / ${Number(l.completionTokens || 0)} tokens`,
    reviewed: l.createdAt ? new Date(l.createdAt).toLocaleString() : '—',
    status: l.status === 'SUCCESS' ? 'Success' : 'Failed',
  }))

  const complianceLogs = (usageData?.complianceLogs || []).map((c) => ({
    id: c.displayId || c.id?.slice(0, 8),
    event: c.action,
    actor: c.actor,
    context: c.target || c.details || '—',
    date: c.timestamp ? new Date(c.timestamp).toLocaleString() : '—',
    severity: c.severity || 'Info',
  }))

  const [overrides, setOverrides] = useState([
    { key: '1', name: 'Global · all features', desc: 'Master switch — controls AI endpoints across clinics', date: providerConfigured ? 'Gemini Provider Configured' : 'GEMINI_API_KEY not configured in backend env', status: 'Enforced', enabled: true },
    { key: '2', name: 'Clinical Note Summarization', desc: 'Require clinician review before notes are finalized', date: 'Active policy', status: 'Enforced', enabled: true },
    { key: '3', name: 'Voice Dictation', desc: 'Clinician edits transcript before saving to consultation_notes', date: 'Active policy', status: 'Enforced', enabled: true },
  ])

  return (
    <div className="space-y-6">
      {/* ── Title Header ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-850 dark:text-white m-0 tracking-tight">AI Management</h1>
          <p className="text-slate-400 text-xs mt-1 font-semibold">Live database telemetry for AI requests, token consumption, clinic quotas, and audit logs</p>
        </div>
        <div className="flex items-center gap-2">
          <Tag color={providerConfigured ? 'success' : 'warning'} className="rounded-full border-none font-bold text-[10px] px-3 py-1 m-0">
            {providerConfigured ? 'Gemini Provider: Configured' : 'Gemini Provider: Missing API Key'}
          </Tag>
          <Button size="small" icon={<SyncOutlined spin={loadingUsage} />} onClick={fetchUsageData} className="rounded-xl text-xs font-bold">
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Sub-tabs ── */}
      <div className="flex flex-wrap gap-2 pb-2">
        {['AI Governance', 'Analytics', 'AI Safety'].map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-xs font-bold transition-all border border-solid rounded-full cursor-pointer ${
              activeTab === tab 
                ? 'bg-[#8C4BFF] text-white border-[#8C4BFF]' 
                : 'bg-transparent text-slate-500 border-transparent hover:text-slate-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {activeTab === 'AI Governance' && (
        <div className="space-y-6">
          {/* Key Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Total AI Requests</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{summary.totalRequests.toLocaleString()}</h3>
                <span className="text-[9px] text-emerald-600 font-bold block mt-1">{summary.successfulRequests} succeeded · <span className="text-rose-500">{summary.failedRequests} failed</span></span>
              </div>
              <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-500">
                <SyncOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Tokens Used</span>
                <h3 className="text-2xl font-black text-slate-805 dark:text-slate-200 mt-3 mb-0">{summary.totalTokens.toLocaleString()}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">{summary.avgTokensPerRequest} avg tokens / request</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-purple-50 flex items-center justify-center text-purple-500">
                <DatabaseOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Estimated AI Cost</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">${Number(summary.totalEstimatedCostUsd || 0).toFixed(4)}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">Tracked from provider tokens</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-500">
                <DollarOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Failed / Blocked Calls</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{summary.failedRequests}</h3>
                <span className="text-[9px] text-rose-500 font-bold block mt-1">{summary.consultationNotesCount} clinical notes in DB</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-rose-50 flex items-center justify-center text-rose-500">
                <SafetyCertificateOutlined style={{ fontSize: 13 }} />
              </div>
            </div>
          </div>

          {/* Cost and Usage Trend */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 block">Usage & Cost Trend</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Monthly AI requests and dollar cost</span>
            </div>
          }>
            <div className="h-80 w-full min-w-0">
              <ResponsiveContainer width="100%" height={320} minWidth={0} initialDimension={{ width: 520, height: 320 }}>
                <AreaChart data={aiTrendData} margin={{ top: 10, right: -10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorRequests" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#30D2BE" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="#30D2BE" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorCost" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#8C4BFF" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="#8C4BFF" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="name" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis yAxisId="left" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `${v/1000}K`} />
                  <YAxis yAxisId="right" orientation="right" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} tickFormatter={(v) => `$${v/1000}k`} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }} />
                  <Area yAxisId="left" type="monotone" dataKey="requests" stroke="#30D2BE" fillOpacity={1} fill="url(#colorRequests)" strokeWidth={2.5} />
                  <Area yAxisId="right" type="monotone" dataKey="cost" stroke="#8C4BFF" fillOpacity={1} fill="url(#colorCost)" strokeWidth={2.5} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="flex gap-4 justify-center text-xs font-bold text-slate-500 mt-4 select-none">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#30D2BE]" /> Requests</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-[#8C4BFF]" /> Cost</span>
            </div>
          </Card>

          {/* AI Limits per Tier */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 block">AI Limits per Tier</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Monthly request quotas and feature entitlements</span>
            </div>
          }>
            <div className="space-y-6">
              {clinicUsage.length === 0 ? (
                <div className="text-xs text-slate-400 font-semibold">No clinic AI quota records available yet.</div>
              ) : clinicUsage.map((c) => (
                <div key={c.id} className="space-y-2">
                  <div className="flex justify-between items-start text-xs">
                    <div>
                      <span className="font-bold text-slate-800 dark:text-slate-200 block">{c.clinic} <span className="text-[10px] text-slate-400">({c.plan})</span></span>
                      <span className="text-[10px] text-slate-400 font-semibold block mt-0.5">{c.loggedRequests} logged calls · {c.totalTokens.toLocaleString()} tokens</span>
                    </div>
                    <span className="font-bold text-slate-700 dark:text-slate-300">{c.aiUsageCount} / {c.aiUsageLimit} used</span>
                  </div>
                  <Progress percent={c.utilizationPct} strokeColor={c.utilizationPct >= 85 ? '#EF4444' : '#8C4BFF'} showInfo={false} size="small" />
                </div>
              ))}
            </div>
          </Card>

          {/* User-wise AI Usage Breakdown */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 text-sm block">User-wise AI Usage</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Per-user request counts, token consumption, and status</span>
            </div>
          }>
            <Table
              dataSource={userBreakdown.map((u, idx) => ({ ...u, key: u.userId || idx }))}
              pagination={{ pageSize: 5 }}
              locale={{ emptyText: 'No user AI usage logged yet' }}
              columns={[
                { title: 'USER', dataIndex: 'userName', render: (n) => <span className="font-bold text-slate-800 dark:text-slate-200">{n}</span> },
                { title: 'ROLE', dataIndex: 'userRole' },
                { title: 'CLINIC', dataIndex: 'clinicName' },
                { title: 'REQUESTS', dataIndex: 'requests' },
                { title: 'SUCCESS / FAIL', render: (_, r) => <span><span className="text-emerald-600 font-bold">{r.successCount}</span> / <span className="text-rose-500 font-bold">{r.failedCount}</span></span> },
                { title: 'TOKENS', dataIndex: 'totalTokens', render: (t) => Number(t || 0).toLocaleString() },
              ]}
            />
          </Card>

          {/* Prompt Management table */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 text-sm block">Prompt Management</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Active AI capabilities across the platform</span>
            </div>
          }>
            <Table
              dataSource={promptCatalog}
              rowKey="id"
              pagination={false}
              columns={[
                { title: 'ID', dataIndex: 'id', render: (id) => <span className="font-mono text-slate-400 font-semibold">{id}</span> },
                { title: 'NAME', dataIndex: 'name', render: (n) => <span className="font-mono font-bold text-slate-805 dark:text-slate-200">{n}</span> },
                { title: 'FEATURE', dataIndex: 'feature' },
                { title: 'VERSION', dataIndex: 'version', render: (v) => <span className="font-bold">{v}</span> },
                { title: 'OWNER', dataIndex: 'owner' },
                {
                  title: 'STATUS',
                  dataIndex: 'status',
                  render: (s) => (
                    <Tag color={s === 'Active' ? 'success' : 'warning'} className="rounded-full border-none font-bold text-[9px] px-2.5 py-0.5">
                      {s}
                    </Tag>
                  )
                }
              ]}
            />
          </Card>

          {/* Recent AI Request Log */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 text-sm block">AI Request History</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Live log of AI requests, token consumption, and failures</span>
            </div>
          }>
            <Table
              dataSource={noteAuditLog}
              rowKey={(r) => `${r.id}-${r.reviewed}`}
              pagination={{ pageSize: 8 }}
              locale={{ emptyText: 'No AI requests recorded yet' }}
              columns={[
                { title: 'ID', dataIndex: 'id', render: (id) => <span className="font-mono text-slate-400 font-semibold">{id}</span> },
                { title: 'CLINIC / USER', dataIndex: 'clinic' },
                { title: 'FEATURE', dataIndex: 'feature' },
                { title: 'TOKENS (IN / OUT)', dataIndex: 'tokens' },
                { title: 'TIMESTAMP', dataIndex: 'reviewed' },
                {
                  title: 'STATUS',
                  dataIndex: 'status',
                  render: (s) => (
                    <Tag color={s === 'Success' ? 'success' : 'error'} className="border-none font-bold text-[9px] rounded-full px-2 py-0.5 uppercase">
                      {s}
                    </Tag>
                  )
                }
              ]}
            />
          </Card>
        </div>
      )}

      {activeTab === 'Analytics' && (
        <div className="space-y-6">
          {/* Key Stats Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Top Feature</span>
                <h3 className="text-xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{analyticsFeaturesData[0]?.name || 'AI Chat'}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">{analyticsFeaturesData[0]?.requests || 0} requests logged</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-purple-50 flex items-center justify-center text-purple-500">
                <SyncOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Total Requests</span>
                <h3 className="text-2xl font-black text-slate-805 dark:text-slate-200 mt-3 mb-0">{summary.totalRequests}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">{usageData?.featureBreakdown?.length || 0} features used</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-500">
                <SyncOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Active AI Users</span>
                <h3 className="text-2xl font-black text-slate-805 dark:text-slate-200 mt-3 mb-0">{userBreakdown.length}</h3>
                <span className="text-[9px] text-emerald-605 font-bold block mt-1">Unique users logged</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-500">
                <UserOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Success Rate</span>
                <h3 className="text-2xl font-black text-slate-850 dark:text-slate-200 mt-3 mb-0">
                  {summary.totalRequests > 0 ? `${Math.round((summary.successfulRequests / summary.totalRequests) * 100)}%` : '0%'}
                </h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">Provider response reliability</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-550">
                <CheckCircleOutlined style={{ fontSize: 13 }} />
              </div>
            </div>
          </div>

          {/* Most-used AI Features */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-800 dark:text-slate-200 block">AI Requests by Feature</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Real usage aggregated from ai_usage_logs</span>
            </div>
          }>
            <div className="h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height={256} minWidth={0} initialDimension={{ width: 520, height: 256 }}>
                <BarChart layout="vertical" data={analyticsFeaturesData} margin={{ top: 10, right: 30, left: 100, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" horizontal={false} />
                  <XAxis type="number" stroke="#94A3B8" fontSize={10} tickLine={false} axisLine={false} />
                  <YAxis type="category" dataKey="name" stroke="#64748B" fontSize={10} tickLine={false} axisLine={false} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.08)' }} />
                  <Bar dataKey="requests" fill="#8C4BFF" radius={[0, 4, 4, 0]} barSize={16} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* AI Adoption by Clinic */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-805 dark:text-slate-200 text-sm block">AI Quota & Usage by Clinic</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Clinic quota usage from live database</span>
            </div>
          }>
            <Table
              dataSource={adoptionClinics}
              pagination={false}
              columns={[
                { title: 'CLINIC', dataIndex: 'clinic', render: (c) => <span className="font-bold text-slate-805 dark:text-slate-200">{c}</span> },
                {
                  title: 'PLAN',
                  dataIndex: 'plan',
                  render: (p) => (
                    <Tag color={p === 'Enterprise' ? 'purple' : p === 'Professional' ? 'blue' : 'default'} className="rounded-full border-none font-bold text-[9px] px-2 py-0.2">
                      {p}
                    </Tag>
                  )
                },
                { title: 'QUOTA USED', dataIndex: 'seats' },
                {
                  title: 'UTILIZATION',
                  dataIndex: 'adoption',
                  render: (pct) => (
                    <div className="flex items-center gap-2">
                      <Progress percent={pct} strokeColor={pct >= 70 ? '#30D2BE' : '#F59E0B'} showInfo={false} size="small" style={{ width: 60 }} />
                      <span className="text-[10px] font-bold text-slate-400">{pct}%</span>
                    </div>
                  )
                },
                { title: 'LOGGED CALLS & TOKENS', dataIndex: 'requests', render: (r) => <span className="font-bold text-slate-705 dark:text-slate-300">{r}</span> }
              ]}
            />
          </Card>
        </div>
      )}

      {activeTab === 'AI Safety' && (
        <div className="space-y-6">
          {/* Safety Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Successful AI Calls</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{summary.successfulRequests}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">Verified provider responses</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-emerald-50 flex items-center justify-center text-emerald-500">
                <CheckCircleOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Failed AI Calls</span>
                <h3 className="text-2xl font-black text-slate-805 dark:text-slate-200 mt-3 mb-0">{summary.failedRequests}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">Credentials / quota / provider errors</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-rose-50 flex items-center justify-center text-rose-500">
                <SafetyCertificateOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Clinical Notes Saved</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{summary.consultationNotesCount}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">ConsultationNote records in DB</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-amber-50 flex items-center justify-center text-amber-500">
                <ClockCircleOutlined style={{ fontSize: 13 }} />
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-start">
              <div>
                <span className="text-[10px] uppercase font-bold text-slate-400 tracking-wider">Active Policies</span>
                <h3 className="text-2xl font-black text-slate-800 dark:text-slate-200 mt-3 mb-0">{overrides.filter(o => o.enabled).length} / {overrides.length}</h3>
                <span className="text-[9px] text-slate-400 font-bold block mt-1">Safety controls active</span>
              </div>
              <div className="w-8 h-8 rounded-full bg-purple-50 flex items-center justify-center text-purple-500">
                <SlidersOutlined style={{ fontSize: 13 }} />
              </div>
            </div>
          </div>

          {/* Compliance Logging */}
          <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900 overflow-hidden" title={
            <div className="text-xs">
              <span className="font-bold text-slate-805 dark:text-slate-200 text-sm block">Compliance & Security Audit Logs</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Live entries from audit_logs</span>
            </div>
          }>
            <Table
              dataSource={complianceLogs}
              rowKey={(r) => `${r.id}-${r.date}`}
              pagination={{ pageSize: 6 }}
              locale={{ emptyText: 'No security or compliance audit logs found' }}
              columns={[
                { title: 'ID', dataIndex: 'id', render: (id) => <span className="font-mono text-slate-400 font-semibold">{id}</span> },
                { title: 'EVENT', dataIndex: 'event', render: (e) => <span className="font-bold text-slate-750 dark:text-slate-200">{e}</span> },
                { title: 'ACTOR', dataIndex: 'actor' },
                { title: 'CONTEXT', dataIndex: 'context' },
                { title: 'TIMESTAMP', dataIndex: 'date' },
                {
                  title: 'SEVERITY',
                  dataIndex: 'severity',
                  render: (sev) => (
                    <Tag color={sev === 'Critical' ? 'error' : sev === 'Warning' ? 'warning' : 'processing'} className="border-none font-bold text-[9px] rounded-full px-2.5 py-0.2">
                      {sev}
                    </Tag>
                  )
                }
              ]}
            />
          </Card>

          {/* Manual Override Controls */}
          <div className="space-y-3">
            <div className="text-xs">
              <span className="font-bold text-slate-805 dark:text-slate-200 text-sm block">Manual Override Controls</span>
              <span className="text-slate-400 text-[10px] block mt-0.5 font-medium">Toggle safety behaviors and feature controls</span>
            </div>

            <div className="space-y-3">
              {overrides.map((item, index) => (
                <div key={item.key} className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex justify-between items-center">
                  <div>
                    <span className="font-bold text-xs text-slate-800 dark:text-slate-200 block">{item.name}</span>
                    <span className="text-[10px] text-slate-450 font-medium block mt-1">{item.desc}</span>
                    <span className="text-[9px] text-slate-400 font-semibold block mt-1">{item.date}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Tag color={item.enabled ? 'success' : 'default'} className="border-none font-bold text-[9px] rounded-full px-2 py-0.5 m-0">
                      {item.enabled ? 'Enforced' : 'Disabled'}
                    </Tag>
                    <Switch checked={item.enabled} style={{ backgroundColor: item.enabled ? '#8C4BFF' : undefined }} onChange={(v) => {
                      setOverrides(p => {
                        const copy = [...p]
                        copy[index].enabled = v
                        return copy
                      })
                      toast.success(`Override behavior for "${item.name}" ${v ? 'Enforced' : 'Disabled'}`)
                    }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
