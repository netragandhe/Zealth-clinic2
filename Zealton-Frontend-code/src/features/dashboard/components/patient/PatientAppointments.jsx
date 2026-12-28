import { useState, useEffect, useCallback, useMemo } from 'react'
import { Card, Table, Tag, Button, Modal, Select, DatePicker, Input, Spin, Alert } from 'antd'
import {
  PlusOutlined,
  VideoCameraOutlined,
  SearchOutlined,
  FilterOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  EnvironmentOutlined,
  ReloadOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { toast } from 'react-hot-toast'
import dayjs from 'dayjs'
import { formatAppointmentTime, categorizeAppointments } from '../../../../utils/appointmentUtils'
import { useClinicStore } from '../../../../store/clinicStore'
import { getPractitionerWorkingDaysSummary } from '../../../../utils/availabilityHelper'
import TimeSlotPicker from '../../../appointments/components/TimeSlotPicker'
import {
  fetchPatientAppointments,
  fetchPatientPractitioners,
  fetchPatientServices,
  fetchPatientBranches,
  fetchPractitionerAvailability,
  createPatientAppointment,
  reschedulePatientAppointment,
  cancelPatientAppointment,
} from '../../../appointments/api/patientBookingApi'

const { Option } = Select

const isPastCalendarDate = (current) => {
  if (!current) return false
  return current.startOf('day').isBefore(dayjs().startOf('day'))
}

export default function PatientAppointments() {
  const store = useClinicStore()
  const [loading, setLoading] = useState(false)
  const [appointmentsError, setAppointmentsError] = useState(null)
  const [telehealthOpen, setTelehealthOpen] = useState(false)
  const [telehealthApp, setTelehealthApp] = useState(null)
  const [bookModalOpen, setBookModalOpen] = useState(false)
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false)
  const [cancelModalOpen, setCancelModalOpen] = useState(false)
  const [selectedApp, setSelectedApp] = useState(null)
  const [activeCall, setActiveCall] = useState(false)
  const [lastConfirmedBooking, setLastConfirmedBooking] = useState(null)

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')

  // Clinic catalog states (strictly from authenticated clinic backend)
  const [practitionersList, setPractitionersList] = useState([])
  const [practitionersLoading, setPractitionersLoading] = useState(false)
  const [practitionersError, setPractitionersError] = useState(null)
  const [servicesList, setServicesList] = useState([])
  const [branchesList, setBranchesList] = useState([])

  // Booking form states
  const [selectedPractitioner, setSelectedPractitioner] = useState('')
  const [selectedBranch, setSelectedBranch] = useState('')
  const [selectedService, setSelectedService] = useState('')
  const [bookingDate, setBookingDate] = useState('')
  const [selectedSlot, setSelectedSlot] = useState(null)
  const [bookingNotes, setBookingNotes] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Dynamic availability states for booking modal
  const [availabilityData, setAvailabilityData] = useState(null)
  const [availabilityLoading, setAvailabilityLoading] = useState(false)
  const [availabilityError, setAvailabilityError] = useState(null)
  const [slotRefreshTick, setSlotRefreshTick] = useState(0)

  // Reschedule modal states
  const [rescheduleDate, setRescheduleDate] = useState('')
  const [rescheduleSlot, setRescheduleSlot] = useState(null)
  const [rescheduleNotes, setRescheduleNotes] = useState('')
  const [rescheduleSubmitting, setRescheduleSubmitting] = useState(false)
  const [rescheduleAvailability, setRescheduleAvailability] = useState(null)
  const [rescheduleAvailLoading, setRescheduleAvailLoading] = useState(false)
  const [rescheduleAvailError, setRescheduleAvailError] = useState(null)
  const [rescheduleRefreshTick, setRescheduleRefreshTick] = useState(0)

  // Cancel modal submission state
  const [isCancelling, setIsCancelling] = useState(false)

  const [appointmentsList, setAppointmentsList] = useState([])

  const [initialFetchTick, setInitialFetchTick] = useState(0)

  const refreshAppointments = useCallback(() => {
    setInitialFetchTick((t) => t + 1)
  }, [])

  const fetchAppointments = useCallback(async () => {
    setLoading(true)
    setAppointmentsError(null)
    try {
      const res = await fetchPatientAppointments()
      if (res?.success && Array.isArray(res.data)) {
        const formatted = res.data.map((app) => {
          const rawStatus = app.status || 'Confirmed'
          const appDate = app.date || (app.createdAt ? new Date(app.createdAt).toISOString().split('T')[0] : '')
          return {
            id: app.id,
            displayId: app.displayId || null,
            date: appDate,
            startTime: app.startTime || app.time || '',
            endTime: app.endTime || '',
            time: formatAppointmentTime(app.startTime || app.time || ''),
            endTimeFormatted: app.endTime ? formatAppointmentTime(app.endTime) : '',
            practitionerId: app.practitionerId || null,
            practitioner: app.practitionerName || 'Practitioner',
            branchId: app.branchId || null,
            clinic: app.branchName || app.location || 'Main Clinic',
            type: app.serviceName || 'General Consultation',
            fee: typeof app.fee === 'number' ? app.fee : 0,
            notes: app.notes || '',
            status: rawStatus,
            rawStatus,
          }
        })
        setAppointmentsList(formatted)
      } else {
        setAppointmentsList([])
      }
    } catch (err) {
      setAppointmentsError(err?.response?.data?.message || 'Unable to load your appointments.')
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchCatalogData = useCallback(async () => {
    setPractitionersLoading(true)
    setPractitionersError(null)
    try {
      const [pracRes, svcRes, branchRes] = await Promise.allSettled([
        fetchPatientPractitioners(),
        fetchPatientServices(),
        fetchPatientBranches(),
      ])

      if (pracRes.status === 'fulfilled' && pracRes.value?.success && Array.isArray(pracRes.value.data)) {
        const pracs = pracRes.value.data
        setPractitionersList(pracs)
        setSelectedPractitioner((prev) => {
          if (prev && pracs.some((p) => p.id === prev)) return prev
          return pracs[0]?.id || ''
        })
      } else {
        const errMsg =
          pracRes.status === 'rejected'
            ? pracRes.reason?.response?.data?.message || 'Could not load practitioners for your clinic.'
            : pracRes.value?.message || 'Could not load practitioners for your clinic.'
        setPractitionersError(errMsg)
        setPractitionersList([])
      }

      if (svcRes.status === 'fulfilled' && svcRes.value?.success && Array.isArray(svcRes.value.data)) {
        const svcs = svcRes.value.data
        setServicesList(svcs)
        setSelectedService((prev) => {
          if (prev && svcs.some((s) => s.id === prev)) return prev
          return svcs[0]?.id || ''
        })
      } else {
        setServicesList([])
      }

      if (branchRes.status === 'fulfilled' && branchRes.value?.success && Array.isArray(branchRes.value.data)) {
        setBranchesList(branchRes.value.data)
      } else {
        setBranchesList([])
      }
    } finally {
      setPractitionersLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      fetchAppointments()
      fetchCatalogData()
    })
    return () => {
      active = false
    }
  }, [initialFetchTick, fetchAppointments, fetchCatalogData])

  const chosenPrac = useMemo(
    () => practitionersList.find((p) => p.id === selectedPractitioner) || null,
    [practitionersList, selectedPractitioner]
  )

  const chosenService = useMemo(
    () => servicesList.find((s) => s.id === selectedService) || null,
    [servicesList, selectedService]
  )

  const workingDaysSummary = useMemo(
    () => (chosenPrac ? getPractitionerWorkingDaysSummary(chosenPrac) : null),
    [chosenPrac]
  )

  const effectiveBranchId = useMemo(() => {
    if (selectedBranch && branchesList.some((b) => b.id === selectedBranch)) return selectedBranch
    if (chosenPrac?.branchId) return chosenPrac.branchId
    return branchesList[0]?.id || ''
  }, [selectedBranch, chosenPrac, branchesList])

  // Dynamically fetch live available slots whenever practitioner, date, service, or branch changes
  useEffect(() => {
    if (!bookModalOpen || !selectedPractitioner || !bookingDate) {
      return
    }

    const controller = new AbortController()
    let active = true

    const loadSlots = async () => {
      setAvailabilityLoading(true)
      setAvailabilityError(null)
      try {
        const res = await fetchPractitionerAvailability({
          practitionerId: selectedPractitioner,
          date: bookingDate,
          serviceId: chosenService?.id || undefined,
          branchId: effectiveBranchId || undefined,
          signal: controller.signal,
        })
        if (!active) return
        if (res?.success && res.data) {
          setAvailabilityData(res.data)
          setSelectedSlot((prev) => {
            if (!prev) return null
            const stillAvailable = (res.data.slots || []).find(
              (s) => s.startTime === prev.startTime && s.available
            )
            return stillAvailable || null
          })
        } else {
          setAvailabilityData(null)
          setAvailabilityError(res?.message || 'Unable to retrieve practitioner availability.')
        }
      } catch (err) {
        if (!active || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return
        setAvailabilityData(null)
        setAvailabilityError(
          err?.response?.data?.message || 'Failed to load live available time slots. Please try again.'
        )
      } finally {
        if (active) setAvailabilityLoading(false)
      }
    }

    loadSlots()
    return () => {
      active = false
      controller.abort()
    }
  }, [
    bookModalOpen,
    selectedPractitioner,
    bookingDate,
    chosenService?.id,
    effectiveBranchId,
    slotRefreshTick,
  ])

  // Resolve practitioner ID for reschedule modal
  const reschedulePractitionerId = useMemo(() => {
    if (!selectedApp) return ''
    if (selectedApp.practitionerId) return selectedApp.practitionerId
    const byName = practitionersList.find((p) => p.name === selectedApp.practitioner)
    return byName?.id || ''
  }, [selectedApp, practitionersList])

  // Dynamically fetch live available slots for reschedule modal
  useEffect(() => {
    if (!rescheduleModalOpen || !selectedApp || !reschedulePractitionerId || !rescheduleDate) {
      return
    }

    const controller = new AbortController()
    let active = true

    const loadRescheduleSlots = async () => {
      setRescheduleAvailLoading(true)
      setRescheduleAvailError(null)
      try {
        const matchedService = servicesList.find((s) => s.name === selectedApp.type)
        const res = await fetchPractitionerAvailability({
          practitionerId: reschedulePractitionerId,
          date: rescheduleDate,
          serviceId: matchedService?.id || undefined,
          serviceName: !matchedService ? selectedApp.type : undefined,
          branchId: selectedApp.branchId || undefined,
          excludeAppointmentId: selectedApp.id,
          signal: controller.signal,
        })
        if (!active) return
        if (res?.success && res.data) {
          setRescheduleAvailability(res.data)
          setRescheduleSlot((prev) => {
            if (!prev) return null
            const stillAvailable = (res.data.slots || []).find(
              (s) => s.startTime === prev.startTime && s.available
            )
            return stillAvailable || null
          })
        } else {
          setRescheduleAvailability(null)
          setRescheduleAvailError(res?.message || 'Unable to load available times for rescheduling.')
        }
      } catch (err) {
        if (!active || err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError') return
        setRescheduleAvailability(null)
        setRescheduleAvailError(
          err?.response?.data?.message || 'Failed to load available times. Please try again.'
        )
      } finally {
        if (active) setRescheduleAvailLoading(false)
      }
    }

    loadRescheduleSlots()
    return () => {
      active = false
      controller.abort()
    }
  }, [
    rescheduleModalOpen,
    selectedApp,
    reschedulePractitionerId,
    rescheduleDate,
    servicesList,
    rescheduleRefreshTick,
  ])

  const openBookModal = () => {
    setSelectedSlot(null)
    setAvailabilityData(null)
    setAvailabilityError(null)
    setBookingNotes('')
    if (!bookingDate) {
      setBookingDate(dayjs().format('YYYY-MM-DD'))
    }
    if (practitionersList.length === 0 && !practitionersLoading) {
      fetchCatalogData()
    }
    setBookModalOpen(true)
  }

  const handlePractitionerChange = (pracId) => {
    setSelectedPractitioner(pracId)
    const nextPrac = practitionersList.find((p) => p.id === pracId)
    setSelectedBranch(nextPrac?.branchId || '')
    setSelectedSlot(null)
    setAvailabilityData(null)
    setAvailabilityError(null)
  }

  const handleServiceChange = (serviceId) => {
    setSelectedService(serviceId)
    setSelectedSlot(null)
  }

  const handleBranchChange = (branchId) => {
    setSelectedBranch(branchId)
    setSelectedSlot(null)
  }

  const handleDateChange = (_, dateStr) => {
    setBookingDate(dateStr || '')
    setSelectedSlot(null)
    setAvailabilityData(null)
    setAvailabilityError(null)
  }

  const handleBookSubmit = async (e) => {
    e.preventDefault()

    if (!selectedPractitioner || !chosenPrac) {
      toast.error('Please select a practitioner.')
      return
    }
    if (!bookingDate) {
      toast.error('Please select an appointment date.')
      return
    }
    if (!selectedSlot || !selectedSlot.available) {
      toast.error('Please select an available appointment time slot.')
      return
    }
    if (isSubmitting) return

    setIsSubmitting(true)
    try {
      const selectedBranchObj = branchesList.find((b) => b.id === effectiveBranchId) || null
      const payload = {
        practitionerId: chosenPrac.id,
        practitionerName: chosenPrac.name,
        branchId: selectedBranchObj?.id || chosenPrac.branchId || undefined,
        branchName: selectedBranchObj?.name || chosenPrac.branchName || chosenPrac.clinic || undefined,
        serviceId: chosenService?.id || undefined,
        serviceName: chosenService?.name || undefined,
        date: bookingDate,
        startTime: selectedSlot.startTime,
        notes: bookingNotes.trim(),
      }

      const res = await createPatientAppointment(payload)
      if (res?.success && res.data) {
        const booked = res.data
        setLastConfirmedBooking({
          id: booked.id,
          displayId: booked.displayId || null,
          practitioner: booked.practitionerName || chosenPrac.name,
          service: booked.serviceName || chosenService?.name || 'General Consultation',
          branch: booked.branchName || availabilityData?.branchName || 'Main Clinic',
          date: booked.date,
          startTime: formatAppointmentTime(booked.startTime),
          endTime: booked.endTime ? formatAppointmentTime(booked.endTime) : '',
          timezoneLabel: availabilityData?.timezoneLabel || '',
        })
        toast.success('Appointment booked successfully!')
        setBookModalOpen(false)
        setSelectedSlot(null)
        setBookingNotes('')
        setSlotRefreshTick((t) => t + 1)

        await fetchAppointments()
        if (typeof store.fetchAppointments === 'function') {
          store.fetchAppointments()
        }
      } else {
        toast.error(res?.message || 'Could not confirm appointment. Please check availability and retry.')
      }
    } catch (err) {
      const status = err?.response?.status
      const errData = err?.response?.data
      const errMsg =
        errData?.message || 'Failed to submit appointment booking. Please check slot availability and try again.'

      if (status === 409 || errData?.isConflict || errData?.isUnavailable) {
        setSelectedSlot(null)
        setSlotRefreshTick((t) => t + 1)
        Modal.warning({
          title: status === 409 ? 'Time Slot No Longer Available' : 'Practitioner Unavailable',
          centered: true,
          content: errMsg,
          okText: 'Choose Another Slot',
          okButtonProps: { style: { backgroundColor: '#8C4BFF', borderColor: '#8C4BFF', borderRadius: '8px' } },
        })
        return
      }

      toast.error(errMsg)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleRescheduleClick = (app) => {
    setSelectedApp(app)
    const initialDate =
      app.date && !dayjs(app.date, 'YYYY-MM-DD').startOf('day').isBefore(dayjs().startOf('day'))
        ? app.date
        : dayjs().format('YYYY-MM-DD')
    setRescheduleDate(initialDate)
    setRescheduleSlot(null)
    setRescheduleNotes('')
    setRescheduleAvailability(null)
    setRescheduleAvailError(null)
    setRescheduleModalOpen(true)
  }

  const submitReschedule = async (e) => {
    e.preventDefault()
    if (!selectedApp) return
    if (!rescheduleDate) {
      toast.error('Please select a new date.')
      return
    }
    if (!rescheduleSlot || !rescheduleSlot.available) {
      toast.error('Please select an available time slot.')
      return
    }
    if (rescheduleSubmitting) return

    setRescheduleSubmitting(true)
    try {
      const res = await reschedulePatientAppointment(selectedApp.id, {
        date: rescheduleDate,
        startTime: rescheduleSlot.startTime,
        endTime: rescheduleSlot.endTime,
        notes: rescheduleNotes.trim() || undefined,
      })

      if (res?.success) {
        toast.success(`Appointment with ${selectedApp.practitioner} rescheduled successfully.`)
        setRescheduleModalOpen(false)
        setRescheduleSlot(null)
        setRescheduleNotes('')
        setRescheduleRefreshTick((t) => t + 1)
        await fetchAppointments()
        if (typeof store.fetchAppointments === 'function') {
          store.fetchAppointments()
        }
      } else {
        toast.error(res?.message || 'Could not reschedule appointment.')
      }
    } catch (err) {
      const status = err?.response?.status
      const errData = err?.response?.data
      const errMsg = errData?.message || 'Failed to reschedule appointment. Please try another slot.'

      if (status === 409 || errData?.isConflict || errData?.isUnavailable) {
        setRescheduleSlot(null)
        setRescheduleRefreshTick((t) => t + 1)
        Modal.warning({
          title: status === 409 ? 'Time Slot Conflict' : 'Practitioner Unavailable',
          centered: true,
          content: errMsg,
          okText: 'Choose Another Slot',
          okButtonProps: { style: { backgroundColor: '#8C4BFF', borderColor: '#8C4BFF', borderRadius: '8px' } },
        })
        return
      }

      toast.error(errMsg)
    } finally {
      setRescheduleSubmitting(false)
    }
  }

  const handleCancelClick = (app) => {
    setSelectedApp(app)
    setCancelModalOpen(true)
  }

  const submitCancel = async () => {
    if (!selectedApp || isCancelling) return
    setIsCancelling(true)
    try {
      const res = await cancelPatientAppointment(selectedApp.id)
      if (res?.success) {
        setAppointmentsList((prev) =>
          prev.map((a) => (a.id === selectedApp.id ? { ...a, status: 'Cancelled', rawStatus: 'Cancelled' } : a))
        )
        toast.success('Appointment cancelled successfully.')
        setCancelModalOpen(false)
        setSlotRefreshTick((t) => t + 1)
        if (typeof store.fetchAppointments === 'function') {
          store.fetchAppointments()
        }
      } else {
        toast.error(res?.message || 'Could not cancel appointment.')
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to cancel appointment. Please try again.')
    } finally {
      setIsCancelling(false)
    }
  }

  // Categorized & Filtered Lists based on Search, Status, and Scheduled DateTime
  const { upcomingApps, pastApps } = categorizeAppointments(appointmentsList, {
    searchTerm,
    statusFilter,
  })

  const selectedBranchObj = branchesList.find((b) => b.id === effectiveBranchId) || null
  const displayFee =
    chosenService && typeof chosenService.price === 'number'
      ? chosenService.price
      : chosenPrac && typeof chosenPrac.consultationFee === 'number'
        ? chosenPrac.consultationFee
        : 0

  const canConfirmBooking = Boolean(
    !isSubmitting &&
      !availabilityLoading &&
      selectedPractitioner &&
      bookingDate &&
      selectedSlot &&
      selectedSlot.available
  )

  const canConfirmReschedule = Boolean(
    !rescheduleSubmitting &&
      !rescheduleAvailLoading &&
      rescheduleDate &&
      rescheduleSlot &&
      rescheduleSlot.available
  )

  return (
    <div className="space-y-6">
      {/* Recent Booking Confirmation Banner */}
      {lastConfirmedBooking && (
        <Alert
          type="success"
          showIcon
          closable
          onClose={() => setLastConfirmedBooking(null)}
          className="rounded-2xl border-emerald-200 dark:border-emerald-900/60"
          message={
            <span className="font-bold text-xs text-emerald-800 dark:text-emerald-200">
              Appointment Confirmed{lastConfirmedBooking.displayId ? ` (${lastConfirmedBooking.displayId})` : ''}
            </span>
          }
          description={
            <div className="text-xs text-emerald-700 dark:text-emerald-300 mt-0.5">
              Booked <strong>{lastConfirmedBooking.service}</strong> with{' '}
              <strong>{lastConfirmedBooking.practitioner}</strong> on{' '}
              <strong>{dayjs(lastConfirmedBooking.date, 'YYYY-MM-DD').format('ddd, D MMM YYYY')}</strong> at{' '}
              <strong>
                {lastConfirmedBooking.startTime}
                {lastConfirmedBooking.endTime ? ` – ${lastConfirmedBooking.endTime}` : ''}
                {lastConfirmedBooking.timezoneLabel ? ` (${lastConfirmedBooking.timezoneLabel})` : ''}
              </strong>{' '}
              ({lastConfirmedBooking.branch}).
            </div>
          }
        />
      )}

      {/* Header and Booking Button */}
      <Card className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm bg-white dark:bg-slate-900">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-sm font-bold text-slate-800 dark:text-white m-0">My Healthcare Bookings</h2>
            <p className="text-slate-400 dark:text-slate-500 text-[10px] mt-0.5 font-semibold">
              Book with live practitioner availability, manage reschedules, and view your appointment history.
            </p>
          </div>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={openBookModal}
            style={{ backgroundColor: '#8C4BFF', borderColor: '#8C4BFF' }}
            className="rounded-xl font-bold text-xs h-9 text-white"
          >
            Book New Appointment
          </Button>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center gap-3 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800">
          <Input
            prefix={<SearchOutlined className="text-slate-400 mr-1" />}
            placeholder="Search by practitioner, service, or clinic..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full sm:w-72 rounded-xl text-xs h-9"
          />
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <FilterOutlined /> Status:
            </span>
            <Select
              value={statusFilter}
              onChange={(val) => setStatusFilter(val)}
              className="w-36 rounded-xl text-xs"
              size="small"
            >
              <Option value="ALL">All Statuses</Option>
              <Option value="Upcoming">Upcoming</Option>
              <Option value="Completed">Completed</Option>
              <Option value="Cancelled">Cancelled</Option>
              <Option value="Missed">Missed</Option>
            </Select>
          </div>
        </div>
      </Card>

      {appointmentsError && (
        <Alert
          type="error"
          showIcon
          className="rounded-2xl text-xs"
          message={appointmentsError}
          action={
            <Button size="small" icon={<ReloadOutlined />} onClick={refreshAppointments}>
              Retry
            </Button>
          }
        />
      )}

      {/* Upcoming Appointments */}
      <Card
        className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden bg-white dark:bg-slate-900"
        title={
          <span className="font-extrabold text-xs text-slate-700 dark:text-slate-300">
            Upcoming Appointments ({upcomingApps.length})
          </span>
        }
      >
        {loading ? (
          <div className="p-8 text-center">
            <Spin />
          </div>
        ) : upcomingApps.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400 font-medium">
            No upcoming appointments found. Click &ldquo;Book New Appointment&rdquo; to schedule a visit.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {upcomingApps.map((app) => (
              <div
                key={app.id}
                className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 rounded-2xl space-y-3"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 uppercase font-bold block">
                      Session Schedule
                    </span>
                    <span className="font-extrabold text-slate-800 dark:text-slate-200 text-xs block">
                      {app.date} @ {app.time}
                      {app.endTimeFormatted ? ` – ${app.endTimeFormatted}` : ''}
                    </span>
                  </div>
                  <Tag
                    color="purple"
                    className="m-0 border-none rounded-full px-2.5 py-0.5 text-[9px] font-bold uppercase"
                  >
                    {app.status}
                  </Tag>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-slate-500">
                  <div>
                    <span className="text-[9px] text-slate-400 block font-bold">Practitioner</span>
                    <span className="text-slate-700 dark:text-slate-300">{app.practitioner}</span>
                  </div>
                  <div>
                    <span className="text-[9px] text-slate-400 block font-bold">Clinic Location</span>
                    <span className="text-slate-700 dark:text-slate-300">{app.clinic}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[9px] text-slate-400 block font-bold">Appointment Type</span>
                    <span className="text-slate-700 dark:text-slate-300">{app.type}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-150 dark:border-slate-800/80">
                  <Button
                    size="small"
                    icon={<VideoCameraOutlined />}
                    onClick={() => {
                      setTelehealthApp(app)
                      setTelehealthOpen(true)
                    }}
                    className="rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-600 border-none hover:bg-emerald-100 h-8"
                  >
                    Join Telehealth
                  </Button>
                  <Button
                    size="small"
                    onClick={() => handleRescheduleClick(app)}
                    className="rounded-lg text-[10px] font-semibold h-8 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-300"
                  >
                    Reschedule
                  </Button>
                  <Button
                    size="small"
                    danger
                    onClick={() => handleCancelClick(app)}
                    className="rounded-lg text-[10px] font-semibold h-8"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Past/History Appointments */}
      <Card
        className="border border-slate-100 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden bg-white dark:bg-slate-900"
        title={
          <span className="font-extrabold text-xs text-slate-700 dark:text-slate-300">
            Booking History &amp; Past Care Sessions
          </span>
        }
      >
        <Table
          dataSource={pastApps}
          rowKey="id"
          pagination={{ pageSize: 5 }}
          scroll={{ x: 700 }}
          className="border-none"
          columns={[
            {
              title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Date &amp; Time</span>,
              render: (_, rec) => (
                <span className="font-semibold text-xs text-slate-800 dark:text-slate-200 block">
                  {rec.date}{' '}
                  <span className="text-slate-400 text-[10px]">
                    {rec.time}
                    {rec.endTimeFormatted ? ` – ${rec.endTimeFormatted}` : ''}
                  </span>
                </span>
              ),
            },
            {
              title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Practitioner</span>,
              dataIndex: 'practitioner',
              render: (p) => <span className="text-slate-700 dark:text-slate-300 font-semibold text-xs">{p}</span>,
            },
            {
              title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Clinic &amp; Service</span>,
              render: (_, rec) => (
                <div>
                  <span className="text-slate-700 dark:text-slate-300 font-semibold text-xs block">{rec.type}</span>
                  <span className="text-[9px] text-slate-400 block mt-0.5">{rec.clinic}</span>
                </div>
              ),
            },
            {
              title: <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Status</span>,
              dataIndex: 'status',
              render: (s) => (
                <Tag
                  color={s === 'Completed' ? 'success' : s === 'Cancelled' ? 'default' : 'error'}
                  className="rounded-full border-none font-bold text-[9px] px-2.5 py-0.5"
                >
                  {s}
                </Tag>
              ),
            },
          ]}
        />
      </Card>

      {/* Book Appointment Modal (Dynamic Live Availability) */}
      <Modal
        open={bookModalOpen}
        onCancel={() => !isSubmitting && setBookModalOpen(false)}
        title={<span className="font-bold text-slate-800 dark:text-white text-base">Book New Appointment</span>}
        footer={null}
        width={620}
        style={{ top: 24, maxWidth: '95vw' }}
        destroyOnHidden
      >
        <form onSubmit={handleBookSubmit} className="space-y-4 pt-2">
          {practitionersError && (
            <Alert
              type="error"
              showIcon
              className="rounded-xl text-xs"
              message={practitionersError}
              action={
                <Button size="small" icon={<ReloadOutlined />} onClick={fetchCatalogData}>
                  Retry
                </Button>
              }
            />
          )}

          {/* Step 1: Practitioner Selection */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              1. Select Practitioner
            </label>
            <Select
              showSearch
              optionFilterProp="label"
              loading={practitionersLoading}
              placeholder={practitionersLoading ? 'Loading clinic practitioners...' : 'Choose Practitioner'}
              className="w-full rounded-xl"
              value={selectedPractitioner || undefined}
              onChange={handlePractitionerChange}
              notFoundContent={
                practitionersLoading ? <Spin size="small" /> : 'No active practitioners available in your clinic'
              }
              options={practitionersList.map((p) => {
                const feeLabel = p.consultationFee > 0 ? ` • $${Number(p.consultationFee).toFixed(0)}` : ''
                return {
                  value: p.id,
                  label: `${p.name} (${p.specialty || 'Practitioner'}${feeLabel})`,
                }
              })}
            />

            {chosenPrac && (
              <div className="mt-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-slate-600 dark:text-slate-300 font-semibold flex items-center gap-1.5">
                  <CalendarOutlined className="text-[#8C4BFF]" />
                  <span>
                    Working days:{' '}
                    <strong className={workingDaysSummary?.hasSchedule ? 'text-slate-800 dark:text-white' : 'text-amber-600'}>
                      {workingDaysSummary?.label || 'Not configured'}
                    </strong>
                  </span>
                </span>
                {(selectedBranchObj?.name || chosenPrac.branchName) && (
                  <span className="text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1">
                    <EnvironmentOutlined />
                    <span>{selectedBranchObj?.name || chosenPrac.branchName}</span>
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Clinical Service & Branch */}
          <div className={`grid grid-cols-1 ${branchesList.length > 1 ? 'sm:grid-cols-2' : ''} gap-3`}>
            <div>
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                2. Clinical Service
              </label>
              <Select
                placeholder="Choose Service (default 30 min)"
                className="w-full rounded-xl"
                allowClear
                value={selectedService || undefined}
                onChange={handleServiceChange}
                notFoundContent="No services configured"
              >
                {servicesList.map((s) => (
                  <Option key={s.id} value={s.id}>
                    {s.name}
                    {s.duration ? ` (${s.duration} min)` : ''}
                    {s.price !== undefined ? ` - $${Number(s.price).toFixed(2)}` : ''}
                  </Option>
                ))}
              </Select>
            </div>

            {branchesList.length > 1 && (
              <div>
                <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
                  Clinic Branch
                </label>
                <Select
                  placeholder="Choose Branch"
                  className="w-full rounded-xl"
                  value={effectiveBranchId || undefined}
                  onChange={handleBranchChange}
                >
                  {branchesList.map((b) => (
                    <Option key={b.id} value={b.id}>
                      {b.name} {b.timezoneLabel ? `(${b.timezoneLabel})` : ''}
                    </Option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          {/* Step 3: Appointment Date */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              3. Select Appointment Date
            </label>
            <DatePicker
              className="w-full rounded-xl h-10"
              format="YYYY-MM-DD"
              value={bookingDate ? dayjs(bookingDate, 'YYYY-MM-DD') : null}
              disabledDate={isPastCalendarDate}
              onChange={handleDateChange}
              placeholder="Choose today or an upcoming date"
              allowClear={false}
            />
          </div>

          {/* Step 4: Dynamic Available Time Slots */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block m-0">
                4. Select Available Time Slot
              </label>
              {bookingDate && selectedPractitioner && !availabilityLoading && (
                <button
                  type="button"
                  onClick={() => setSlotRefreshTick((t) => t + 1)}
                  className="text-[10px] font-bold text-[#8C4BFF] hover:underline bg-transparent border-0 cursor-pointer flex items-center gap-1 p-0"
                >
                  <ReloadOutlined style={{ fontSize: 10 }} /> Refresh times
                </button>
              )}
            </div>
            <TimeSlotPicker
              availabilityData={availabilityData}
              loading={availabilityLoading}
              error={availabilityError}
              onRetry={() => setSlotRefreshTick((t) => t + 1)}
              selectedSlotStart={selectedSlot?.startTime || ''}
              onSelectSlot={(slot) => setSelectedSlot(slot)}
              hasPractitioner={Boolean(selectedPractitioner)}
              hasDate={Boolean(bookingDate)}
            />
          </div>

          {/* Pre-Confirmation Summary */}
          {chosenPrac && bookingDate && selectedSlot && (
            <div className="p-3.5 rounded-xl bg-[#8C4BFF]/5 dark:bg-[#8C4BFF]/10 border border-[#8C4BFF]/25 space-y-1.5">
              <div className="text-[10px] font-extrabold text-[#8C4BFF] uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircleOutlined /> Appointment Summary
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700 dark:text-slate-200 font-semibold">
                <div className="flex items-center gap-1.5">
                  <UserOutlined className="text-slate-400" />
                  <span>{chosenPrac.name}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CalendarOutlined className="text-slate-400" />
                  <span>{dayjs(bookingDate, 'YYYY-MM-DD').format('ddd, D MMM YYYY')}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <ClockCircleOutlined className="text-slate-400" />
                  <span>
                    {selectedSlot.label} – {formatAppointmentTime(selectedSlot.endTime)} (
                    {availabilityData?.timezoneLabel || chosenPrac.timezoneLabel || 'Local'})
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <EnvironmentOutlined className="text-slate-400" />
                  <span>
                    {availabilityData?.branchName || selectedBranchObj?.name || chosenPrac.branchName || 'Main Clinic'}
                    {displayFee > 0 ? ` • $${Number(displayFee).toFixed(2)}` : ''}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Notes */}
          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Notes / Care Priorities (Optional)
            </label>
            <Input.TextArea
              placeholder="Enter any symptoms or requests..."
              rows={2}
              className="rounded-xl"
              value={bookingNotes}
              onChange={(e) => setBookingNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              onClick={() => setBookModalOpen(false)}
              disabled={isSubmitting}
              className="rounded-xl font-bold border-slate-200"
            >
              Cancel
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={isSubmitting}
              disabled={!canConfirmBooking}
              style={{ backgroundColor: '#0E1B33', borderColor: '#0E1B33' }}
              className="rounded-xl font-bold text-xs text-white"
            >
              {isSubmitting ? 'Confirming...' : 'Confirm Booking'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Telehealth Consultation Modal */}
      <Modal
        open={telehealthOpen}
        onCancel={() => {
          setTelehealthOpen(false)
          setActiveCall(false)
        }}
        title={<span className="font-bold text-slate-800 dark:text-white text-base">ZealthOS Secure Telehealth Portal</span>}
        footer={null}
        width={750}
        destroyOnHidden
      >
        <div className="p-4 rounded-2xl bg-slate-950 text-white min-h-[380px] flex flex-col justify-between relative overflow-hidden">
          {!activeCall ? (
            <div className="flex-1 flex flex-col items-center justify-center space-y-4 py-8">
              <VideoCameraOutlined style={{ fontSize: 50, color: '#10B981' }} />
              <div className="text-center">
                <h3 className="text-white font-extrabold text-base m-0">
                  Join Consult: {telehealthApp?.practitioner || appointmentsList[0]?.practitioner || 'Treating Clinician'}
                </h3>
                <p className="text-slate-400 text-xs mt-1">
                  {telehealthApp?.type || 'Clinical Telehealth Consultation'}
                </p>
              </div>
              <Button
                type="primary"
                onClick={() => setActiveCall(true)}
                className="bg-emerald-500 border-none rounded-xl font-bold h-10 px-6 text-white text-xs hover:bg-emerald-600 transition-colors"
              >
                Join Video Call Now
              </Button>
            </div>
          ) : (
            <>
              <div className="flex-1 bg-slate-900 rounded-xl relative flex items-center justify-center min-h-[300px]">
                <div className="absolute top-3 left-3 bg-slate-950/80 px-3 py-1 rounded-full text-[10px] font-bold text-emerald-400 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
                  <span>SECURE HD CALL</span>
                </div>

                <div className="text-center space-y-2">
                  <div className="w-20 h-20 rounded-full border-2 border-emerald-500 overflow-hidden mx-auto">
                    <img
                      src="https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150"
                      alt="Practitioner"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <span className="font-bold text-xs block text-slate-200">
                    {telehealthApp?.practitioner || appointmentsList[0]?.practitioner || 'Treating Clinician'}
                  </span>
                  <span className="text-[10px] text-slate-500 block">Connected</span>
                </div>

                <div className="absolute bottom-3 right-3 w-28 h-20 bg-slate-950 rounded-lg border border-slate-700 overflow-hidden">
                  <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400 bg-slate-800 font-bold">
                    You
                  </div>
                </div>
              </div>

              <div className="flex justify-center gap-3 pt-3 border-t border-slate-850">
                <Button
                  danger
                  onClick={() => setActiveCall(false)}
                  className="rounded-full font-bold h-10 w-28 text-white border-none bg-rose-600 hover:bg-rose-700"
                >
                  End Call
                </Button>
              </div>
            </>
          )}
        </div>
      </Modal>

      {/* Reschedule Modal (Dynamic Live Availability) */}
      <Modal
        open={rescheduleModalOpen}
        onCancel={() => !rescheduleSubmitting && setRescheduleModalOpen(false)}
        title={<span className="font-bold text-slate-800 dark:text-white text-base">Reschedule Appointment</span>}
        footer={null}
        width={580}
        style={{ top: 24, maxWidth: '95vw' }}
        destroyOnHidden
      >
        <form onSubmit={submitReschedule} className="space-y-4 pt-2">
          <div className="bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-xs">
            <span className="block text-[10px] text-slate-400 font-bold uppercase mb-1">Current Appointment</span>
            <span className="block font-bold text-slate-700 dark:text-slate-200">
              {selectedApp?.date} @ {selectedApp?.time}
              {selectedApp?.endTimeFormatted ? ` – ${selectedApp.endTimeFormatted}` : ''}
            </span>
            <span className="block text-slate-500">
              {selectedApp?.practitioner} ({selectedApp?.type})
            </span>
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              New Preferred Date
            </label>
            <DatePicker
              className="w-full rounded-xl h-10"
              format="YYYY-MM-DD"
              value={rescheduleDate ? dayjs(rescheduleDate, 'YYYY-MM-DD') : null}
              disabledDate={isPastCalendarDate}
              onChange={(_, dateStr) => {
                setRescheduleDate(dateStr || '')
                setRescheduleSlot(null)
              }}
              allowClear={false}
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1.5">
              Available Time Slots
            </label>
            <TimeSlotPicker
              availabilityData={rescheduleAvailability}
              loading={rescheduleAvailLoading}
              error={rescheduleAvailError}
              onRetry={() => setRescheduleRefreshTick((t) => t + 1)}
              selectedSlotStart={rescheduleSlot?.startTime || ''}
              onSelectSlot={(slot) => setRescheduleSlot(slot)}
              hasPractitioner={Boolean(reschedulePractitionerId)}
              hasDate={Boolean(rescheduleDate)}
            />
          </div>

          <div>
            <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block mb-1">
              Reason for Reschedule (Optional)
            </label>
            <Input.TextArea
              placeholder="Optional..."
              rows={2}
              className="rounded-xl"
              value={rescheduleNotes}
              onChange={(e) => setRescheduleNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              onClick={() => setRescheduleModalOpen(false)}
              disabled={rescheduleSubmitting}
              className="rounded-xl font-bold border-slate-200"
            >
              Close
            </Button>
            <Button
              type="primary"
              htmlType="submit"
              loading={rescheduleSubmitting}
              disabled={!canConfirmReschedule}
              style={{ backgroundColor: '#0E1B33', borderColor: '#0E1B33' }}
              className="rounded-xl font-bold text-xs text-white"
            >
              {rescheduleSubmitting ? 'Saving...' : 'Confirm Reschedule'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Confirmation Modal */}
      <Modal
        open={cancelModalOpen}
        onCancel={() => !isCancelling && setCancelModalOpen(false)}
        title={<span className="font-bold text-rose-600 text-base">Cancel Appointment?</span>}
        footer={null}
        destroyOnHidden
      >
        <div className="space-y-4 pt-2">
          <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed m-0">
            Are you sure you want to cancel your appointment with <strong>{selectedApp?.practitioner}</strong> on{' '}
            <strong>{selectedApp?.date}</strong> at <strong>{selectedApp?.time}</strong>?
          </p>
          <div className="bg-rose-50 text-rose-700 p-3 rounded-xl border border-rose-100 text-[10px] font-semibold">
            Note: Cancellations made within 24 hours of the appointment may incur a cancellation fee as per clinic policy.
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              onClick={() => setCancelModalOpen(false)}
              disabled={isCancelling}
              className="rounded-xl font-bold border-slate-200 dark:border-slate-700"
            >
              Keep Appointment
            </Button>
            <Button
              danger
              loading={isCancelling}
              onClick={submitCancel}
              className="rounded-xl font-bold text-xs"
            >
              {isCancelling ? 'Cancelling...' : 'Yes, Cancel It'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
