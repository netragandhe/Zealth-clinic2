import { useMemo } from 'react'
import { Alert, Button, Spin, Tooltip } from 'antd'
import {
  CalendarOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  ReloadOutlined,
  StopOutlined,
} from '@ant-design/icons'
import { formatAppointmentTime } from '../../../utils/appointmentUtils'

const getHourFrom24h = (time24h) => {
  if (!time24h || typeof time24h !== 'string') return 0
  const [h] = time24h.split(':').map(Number)
  return Number.isFinite(h) ? h : 0
}

const getSlotStatusMeta = (slot, isSelected) => {
  if (isSelected) {
    return { badge: 'Selected', tooltip: `Selected: ${slot.label} – ${formatAppointmentTime(slot.endTime)}` }
  }
  if (slot.available) {
    return { badge: 'Available', tooltip: `Available: ${slot.label} – ${formatAppointmentTime(slot.endTime)}` }
  }
  if (slot.status === 'booked') {
    return { badge: 'Booked', tooltip: slot.reason || 'Already booked' }
  }
  if (slot.status === 'past') {
    return { badge: 'Passed', tooltip: slot.reason || 'Time has already passed' }
  }
  if (slot.status === 'patient_conflict') {
    return { badge: 'Your Booking', tooltip: slot.reason || 'You already have an appointment at this time' }
  }
  return { badge: 'Unavailable', tooltip: slot.reason || 'Slot unavailable' }
}

export default function TimeSlotPicker({
  availabilityData,
  loading = false,
  error = null,
  onRetry,
  selectedSlotStart = '',
  onSelectSlot,
  hasPractitioner = false,
  hasDate = false,
}) {
  const groupedSlots = useMemo(() => {
    const slots = Array.isArray(availabilityData?.slots) ? availabilityData.slots : []
    const morning = []
    const afternoon = []
    const evening = []

    slots.forEach((slot) => {
      const hour = getHourFrom24h(slot.startTime)
      if (hour < 12) morning.push(slot)
      else if (hour < 17) afternoon.push(slot)
      else evening.push(slot)
    })

    return [
      { key: 'morning', title: 'Morning', slots: morning },
      { key: 'afternoon', title: 'Afternoon', slots: afternoon },
      { key: 'evening', title: 'Evening', slots: evening },
    ].filter((group) => group.slots.length > 0)
  }, [availabilityData])

  if (!hasPractitioner || !hasDate) {
    return (
      <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-center">
        <ClockCircleOutlined className="text-slate-400 text-lg mb-1 block" />
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 m-0">
          Select a practitioner and appointment date to load available time slots.
        </p>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="p-6 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col items-center justify-center gap-2">
        <Spin size="small" />
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Checking live practitioner availability...
        </span>
      </div>
    )
  }

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        className="rounded-xl text-xs"
        message="Could not load available appointment times"
        description={
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mt-1">
            <span>{error}</span>
            {onRetry && (
              <Button size="small" icon={<ReloadOutlined />} onClick={onRetry} className="rounded-lg text-xs">
                Retry
              </Button>
            )}
          </div>
        }
      />
    )
  }

  if (!availabilityData) {
    return null
  }

  const slots = Array.isArray(availabilityData.slots) ? availabilityData.slots : []
  const availableCount = availabilityData.summary?.available ?? slots.filter((s) => s.available).length
  const bookedCount = availabilityData.summary?.booked ?? slots.filter((s) => s.status === 'booked').length
  const workingHoursLabel = availabilityData.workingHours
    ? `${formatAppointmentTime(availabilityData.workingHours.startTime)} – ${formatAppointmentTime(availabilityData.workingHours.endTime)}`
    : null

  // Non-working day, past date, or no configured schedule -> show clear message, zero fake slots
  if (!availabilityData.isWorkingDay || slots.length === 0) {
    return (
      <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 text-center space-y-1.5">
        <CalendarOutlined className="text-amber-500 text-lg" />
        <p className="text-xs font-bold text-amber-800 dark:text-amber-300 m-0">
          No Available Appointment Times
        </p>
        <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 m-0">
          {availabilityData.unavailableReason || 'No appointment times are available for the selected practitioner and date.'}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Schedule Metadata Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-100 dark:border-slate-800 text-[11px]">
        <div className="font-semibold text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="font-bold text-slate-800 dark:text-white">{availabilityData.dayOfWeek}</span>
          {workingHoursLabel && (
            <>
              <span className="text-slate-300 dark:text-slate-600">•</span>
              <span>{workingHoursLabel}</span>
            </>
          )}
          <span className="text-slate-300 dark:text-slate-600">•</span>
          <span className="text-[#8C4BFF] font-bold">
            {availabilityData.durationMinutes} min ({availabilityData.timezoneLabel || availabilityData.timezone})
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-bold text-[10px] shrink-0">
          <span className="text-emerald-600 dark:text-emerald-400">{availableCount} available</span>
          {bookedCount > 0 && (
            <span className="text-slate-400 dark:text-slate-500">• {bookedCount} booked</span>
          )}
        </div>
      </div>

      {/* All slots full warning */}
      {availableCount === 0 && (
        <Alert
          type="warning"
          showIcon
          className="rounded-xl text-xs"
          message={
            availabilityData.unavailableReason ||
            'All appointment slots on this date are booked or have already passed. Please select another date.'
          }
        />
      )}

      {/* Grouped Slot Grid */}
      <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
        {groupedSlots.map((group) => (
          <div key={group.key} className="space-y-1.5">
            <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">
              {group.title}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {group.slots.map((slot) => {
                const isSelected = Boolean(slot.available && selectedSlotStart === slot.startTime)
                const meta = getSlotStatusMeta(slot, isSelected)

                let btnClasses =
                  'w-full min-h-[44px] px-2 sm:px-2.5 py-2 rounded-xl border text-left transition-all flex flex-col justify-center items-center gap-0.5 '

                if (isSelected) {
                  btnClasses +=
                    'bg-[#8C4BFF] border-[#8C4BFF] text-white shadow-sm cursor-pointer ring-2 ring-[#8C4BFF]/25'
                } else if (slot.available) {
                  btnClasses +=
                    'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:border-[#8C4BFF] hover:bg-[#8C4BFF]/5 cursor-pointer'
                } else {
                  btnClasses +=
                    'bg-slate-100/80 dark:bg-slate-950/60 border-slate-200/70 dark:border-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed opacity-75'
                }

                return (
                  <Tooltip key={slot.startTime} title={meta.tooltip}>
                    <button
                      type="button"
                      disabled={!slot.available}
                      aria-disabled={!slot.available}
                      aria-pressed={isSelected}
                      data-slot-time={slot.startTime}
                      data-slot-status={slot.status}
                      onClick={() => {
                        if (slot.available && onSelectSlot) {
                          onSelectSlot(slot)
                        }
                      }}
                      className={btnClasses}
                    >
                      <span className={`text-xs font-extrabold leading-tight flex items-center gap-1 ${!slot.available ? 'line-through' : ''}`}>
                        {isSelected && <CheckCircleFilled style={{ fontSize: 11 }} />}
                        {!slot.available && <StopOutlined style={{ fontSize: 10 }} />}
                        <span>{slot.label || formatAppointmentTime(slot.startTime)}</span>
                      </span>
                      <span
                        className={`text-[9px] font-bold uppercase tracking-wide ${
                          isSelected
                            ? 'text-purple-100'
                            : slot.available
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : slot.status === 'booked'
                                ? 'text-rose-400 dark:text-rose-500'
                                : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {meta.badge}
                      </span>
                    </button>
                  </Tooltip>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 pt-1 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Available
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-[#8C4BFF] inline-block" /> Selected
        </span>
        <span className="flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-slate-300 dark:bg-slate-600 inline-block" /> Booked / Unavailable
        </span>
      </div>
    </div>
  )
}
