import React, { useEffect, lazy, Suspense } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ConfigProvider, theme } from 'antd'
import { Toaster } from 'react-hot-toast'
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom'
import ProtectedRoute from './components/ProtectedRoute'
import { SocketProvider } from './context/SocketContext'
import LoginPage from './features/auth/pages/LoginPage'
import { useClinicStore } from './store/clinicStore'
import { usePageTitle } from './hooks/usePageTitle'

const LandingPage = lazy(() => import('./features/landing/LandingPage'))
const ForgotPasswordPage = lazy(() => import('./features/auth/pages/ForgotPasswordPage'))
const RegisterPage = lazy(() => import('./features/auth/pages/RegisterPage'))
const DashboardLayout = lazy(() => import('./layouts/DashboardLayout'))

const DashboardPage = lazy(() => import('./features/dashboard/pages/DashboardPage'))
const SuperAdminDashboardPage = lazy(() => import('./features/dashboard/pages/SuperAdminDashboardPage'))
const SalesExecutiveDashboardPage = lazy(() => import('./features/dashboard/pages/SalesExecutiveDashboardPage'))
const ClinicAdminDashboardPage = lazy(() => import('./features/dashboard/pages/ClinicAdminDashboardPage'))
const PractitionerDashboardPage = lazy(() => import('./features/dashboard/pages/PractitionerDashboardPage'))
const PatientPortalDashboardPage = lazy(() => import('./features/dashboard/pages/PatientPortalDashboardPage'))

const CalendarPage = lazy(() => import('./features/calendar/pages/CalendarPage'))
const SuperAdminCalendarPage = lazy(() => import('./features/calendar/pages/SuperAdminCalendarPage'))
const SalesExecutiveCalendarPage = lazy(() => import('./features/calendar/pages/SalesExecutiveCalendarPage'))
const ClinicAdminCalendarPage = lazy(() => import('./features/calendar/pages/ClinicAdminCalendarPage'))
const PractitionerCalendarPage = lazy(() => import('./features/calendar/pages/PractitionerCalendarPage'))
const PatientPortalCalendarPage = lazy(() => import('./features/calendar/pages/PatientPortalCalendarPage'))

const PatientsPage = lazy(() => import('./features/patients/pages/PatientsPage'))
const ClientProfilePage = lazy(() => import('./features/patients/pages/ClientProfilePage'))
const WaitlistPage = lazy(() => import('./features/patients/pages/WaitlistPage'))
const ContactsPage = lazy(() => import('./features/patients/pages/ContactsPage'))
const ContactProfilePage = lazy(() => import('./features/patients/pages/ContactProfilePage'))

const InvoicesPage = lazy(() => import('./features/invoices/pages/InvoicesPage'))
const ReportsPage = lazy(() => import('./features/reports/pages/ReportsPage'))
const DocumentsPage = lazy(() => import('./features/reports/pages/DocumentsPage'))

const SettingsPage = lazy(() => import('./features/settings/pages/SettingsPage'))
const SuperAdminSettingsPage = lazy(() => import('./features/settings/pages/SuperAdminSettingsPage'))
const SalesExecutiveSettingsPage = lazy(() => import('./features/settings/pages/SalesExecutiveSettingsPage'))
const ClinicAdminSettingsPage = lazy(() => import('./features/settings/pages/ClinicAdminSettingsPage'))
const PractitionerSettingsPage = lazy(() => import('./features/settings/pages/PractitionerSettingsPage'))
const PatientPortalSettingsPage = lazy(() => import('./features/settings/pages/PatientPortalSettingsPage'))
const AdminPage = lazy(() => import('./features/settings/pages/AdminPage'))
const BranchPage = lazy(() => import('./features/settings/pages/BranchPage'))
const DoctorsManagePage = lazy(() => import('./features/settings/pages/DoctorsManagePage'))
const SubscriptionPage = lazy(() => import('./features/settings/pages/SubscriptionPage'))
const AiNotePage = lazy(() => import('./features/settings/pages/AiNotePage'))
const TenantPage = lazy(() => import('./features/settings/pages/TenantPage'))
const PaymentTermsPage = lazy(() => import('./features/settings/pages/PaymentTermsPage'))
const TemplateManagePage = lazy(() => import('./features/settings/pages/TemplateManagePage'))
const AdminProfilePage = lazy(() => import('./features/settings/pages/AdminProfilePage'))

const PaymentsPage = lazy(() => import('./features/payments/pages/PaymentsPage'))
const ProductsPage = lazy(() => import('./features/products/pages/ProductsPage'))
const LiveChatPage = lazy(() => import('./features/chat/pages/LiveChatPage'))

const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm font-medium">
    Loading...
  </div>
)

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})

const getRouteAllowedRoles = (roleParam) => {
  if (roleParam === 'head-admin') return ['head_admin']
  if (roleParam === 'sales') return ['sales', 'head_admin']
  if (roleParam === 'clinic-admin' || roleParam === 'clinic') return ['clinic', 'head_admin']
  if (roleParam === 'practitioner') return ['practitioner', 'head_admin']
  if (roleParam === 'patient') return ['patient', 'head_admin']
  return []
}

function App() {
  const darkMode = useClinicStore((state) => state.darkMode)
  const initStoreData = useClinicStore((state) => state.initStoreData)
  const clinicName = useClinicStore((state) => state.clinicDetails?.name)

  useEffect(() => {
    const publicPaths = ['/', '/login', '/register', '/forgot-password']
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : ''
    const token = typeof window !== 'undefined' ? (localStorage.getItem('token') || localStorage.getItem('accessToken')) : null
    
    if (!publicPaths.includes(currentPath) || token) {
      initStoreData()
    }
  }, [initStoreData])

  // Dynamic page title: "ClinicName — Page | ZealthOS"
  usePageTitle(null)

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark')
      document.body.style.backgroundColor = '#020617'
    } else {
      document.documentElement.classList.remove('dark')
      document.body.style.backgroundColor = '#F8FAFC'
    }
  }, [darkMode])

  return (
    <QueryClientProvider client={queryClient}>
      <SocketProvider>
        <ConfigProvider
          theme={{
            algorithm: darkMode ? theme.darkAlgorithm : theme.defaultAlgorithm,
            token: {
              colorPrimary: darkMode ? '#8C4BFF' : '#0E1B33', // Primary purple in dark mode, Navy in light
              colorSuccess: '#30D2BE', // Brand Teal
              colorInfo: '#8C4BFF', // Brand Purple
              colorWarning: '#F59E0B',
              colorError: '#EF4444',
              borderRadius: 12,
              fontFamily: 'Inter, system-ui, sans-serif',
            },
          }}
        >
          <Toaster position="top-right" toastOptions={{ duration: 3000 }} />
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
            <Routes>
            {/* Public Landing Page */}
            <Route path="/" element={<LandingPage />} />

            {/* Auth Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/register" element={<RegisterPage />} />
            
            {/* Clinic Dashboard Panel Routes */}
            <Route 
              path="/clinic" 
              element={
                <ProtectedRoute allowedRoles={['clinic', 'head_admin']}>
                  <DashboardLayout>
                    <DashboardPage />
                  </DashboardLayout>
                </ProtectedRoute>
              } 
            />
            <Route 
              path="/clinic/:section" 
              element={
                <ProtectedRoute allowedRoles={['clinic', 'head_admin']}>
                  <DashboardLayout>
                    <DashboardPage />
                  </DashboardLayout>
                </ProtectedRoute>
              } 
            />
            {/* Role-Specific Dashboard Routes */}
            <Route path="/head-admin/dashboard" element={<ProtectedRoute allowedRoles={['head_admin']}><DashboardLayout><SuperAdminDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/sales/dashboard" element={<ProtectedRoute allowedRoles={['sales', 'head_admin']}><DashboardLayout><SalesExecutiveDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/dashboard" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/practitioner/dashboard" element={<ProtectedRoute allowedRoles={['practitioner', 'head_admin']}><DashboardLayout><PractitionerDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/patient/dashboard" element={<ProtectedRoute allowedRoles={['patient', 'head_admin']}><DashboardLayout><PatientPortalDashboardPage /></DashboardLayout></ProtectedRoute>} />

            {/* Universal Real-Time Live Chat Routes */}
            <Route path="/head-admin/live-chat" element={<ProtectedRoute allowedRoles={['head_admin']}><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/sales/live-chat" element={<ProtectedRoute allowedRoles={['sales', 'head_admin']}><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/live-chat" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/practitioner/live-chat" element={<ProtectedRoute allowedRoles={['practitioner', 'head_admin']}><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/patient/live-chat" element={<ProtectedRoute allowedRoles={['patient', 'head_admin']}><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/live-chat" element={<ProtectedRoute><DashboardLayout><LiveChatPage /></DashboardLayout></ProtectedRoute>} />

            <Route 
              path="/clinic/calendar" 
              element={
                <ProtectedRoute allowedRoles={['clinic', 'head_admin']}>
                  <DashboardLayout>
                    <CalendarPage />
                  </DashboardLayout>
                </ProtectedRoute>
              } 
            />
            {/* Role-Specific Calendar Routes */}
            <Route 
              path="/head-admin/calendar" 
              element={<ProtectedRoute allowedRoles={['head_admin']}><DashboardLayout><SuperAdminCalendarPage /></DashboardLayout></ProtectedRoute>} 
            />
            <Route 
              path="/sales/calendar" 
              element={<ProtectedRoute allowedRoles={['sales', 'head_admin']}><DashboardLayout><SalesExecutiveCalendarPage /></DashboardLayout></ProtectedRoute>} 
            />
            <Route 
              path="/clinic-admin/calendar" 
              element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminCalendarPage /></DashboardLayout></ProtectedRoute>} 
            />
            <Route 
              path="/practitioner/calendar" 
              element={<ProtectedRoute allowedRoles={['practitioner', 'head_admin']}><DashboardLayout><PractitionerCalendarPage /></DashboardLayout></ProtectedRoute>} 
            />

            {/* Custom Clinic Admin Menu Overrides */}
            <Route path="/clinic-admin/patients" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="patients" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/contacts" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="contacts" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/waitlist" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="waitlist" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/invoices" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="invoices" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/payments-centre" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="payments-centre" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/products" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="products" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/reports" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="reports" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/documents" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="documents" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/consultations" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="consultations" /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/details" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage sectionOverride="details" /></DashboardLayout></ProtectedRoute>} />

            {['head-admin', 'sales', 'clinic-admin', 'practitioner', 'patient'].map(role => (
              <Route
                key={role}
                path={`/${role}`}
                element={
                  <ProtectedRoute allowedRoles={getRouteAllowedRoles(role)}>
                    <Outlet />
                  </ProtectedRoute>
                }
              >
<Route 
              path="patients" 
              element={
                <DashboardLayout>
                  <PatientsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="patients/:id" 
              element={
                <DashboardLayout>
                  <ClientProfilePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="contacts" 
              element={
                <DashboardLayout>
                  <ContactsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="contacts/:id" 
              element={
                <DashboardLayout>
                  <ContactProfilePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="waitlist" 
              element={
                <DashboardLayout>
                  <WaitlistPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="invoices" 
              element={
                <DashboardLayout>
                  <InvoicesPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="reports" 
              element={
                <DashboardLayout>
                  <ReportsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="documents" 
              element={
                <DashboardLayout>
                  <DocumentsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="settings" 
              element={
                <DashboardLayout>
                  {role === 'head-admin' && <SuperAdminSettingsPage />}
                  {role === 'sales' && <SalesExecutiveSettingsPage />}
                  {role === 'clinic-admin' && <ClinicAdminSettingsPage />}
                  {role === 'practitioner' && <PractitionerSettingsPage />}
                  {role === 'patient' && <PatientPortalSettingsPage />}
                </DashboardLayout>
              } 
            />

            <Route 
              path="details" 
              element={
                <DashboardLayout>
                  <ClientProfilePage />
                </DashboardLayout>
              } 
            />

            <Route 
              path="profile" 
              element={
                <DashboardLayout>
                  <AdminProfilePage />
                </DashboardLayout>
              } 
            />

            <Route 
              path="profile/:id" 
              element={
                <DashboardLayout>
                  <AdminProfilePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="branch" 
              element={
                <DashboardLayout>
                  <BranchPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="admin" 
              element={
                <DashboardLayout>
                  <AdminPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="practitioners" 
              element={
                <DashboardLayout>
                  <DoctorsManagePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="subscription" 
              element={
                <DashboardLayout>
                  <SubscriptionPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="ai-notes" 
              element={
                <DashboardLayout>
                  <AiNotePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="tenants" 
              element={
                <DashboardLayout>
                  <TenantPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="payment-terms" 
              element={
                <DashboardLayout>
                  <PaymentTermsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="templates" 
              element={
                <DashboardLayout>
                  <TemplateManagePage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="payments-centre" 
              element={
                <DashboardLayout>
                  <PaymentsPage />
                </DashboardLayout>
              } 
            />
            <Route 
              path="products" 
              element={
                <DashboardLayout>
                  <ProductsPage />
                </DashboardLayout>
              } 
            />
            
            
              </Route>
            ))}
            <Route path="/head-admin/:section" element={<ProtectedRoute allowedRoles={['head_admin']}><DashboardLayout><SuperAdminDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/sales/:section" element={<ProtectedRoute allowedRoles={['sales', 'head_admin']}><DashboardLayout><SalesExecutiveDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/clinic-admin/:section" element={<ProtectedRoute allowedRoles={['clinic', 'head_admin']}><DashboardLayout><ClinicAdminDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/practitioner/:section" element={<ProtectedRoute allowedRoles={['practitioner', 'head_admin']}><DashboardLayout><PractitionerDashboardPage /></DashboardLayout></ProtectedRoute>} />
            <Route path="/patient/:section" element={<ProtectedRoute allowedRoles={['patient', 'head_admin']}><DashboardLayout><PatientPortalDashboardPage /></DashboardLayout></ProtectedRoute>} />
            
            {/* Catch-all redirects to login */}
            <Route path="*" element={<Navigate to="/login" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </ConfigProvider>
    </SocketProvider>
  </QueryClientProvider>
  )
}

export default App
