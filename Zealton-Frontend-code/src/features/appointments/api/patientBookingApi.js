import api from '../../../api/axios'

export const fetchPatientAppointments = async () => {
  const res = await api.get('/api/patient/appointments')
  return res.data
}

export const fetchPatientPractitioners = async () => {
  const res = await api.get('/api/patient/practitioners')
  return res.data
}

export const fetchPatientServices = async () => {
  const res = await api.get('/api/patient/services')
  return res.data
}

export const fetchPatientBranches = async () => {
  const res = await api.get('/api/patient/branches')
  return res.data
}

export const fetchPractitionerAvailability = async ({
  practitionerId,
  date,
  serviceId,
  serviceName,
  branchId,
  excludeAppointmentId,
  signal,
}) => {
  const params = { date }
  if (serviceId) params.serviceId = serviceId
  if (serviceName && !serviceId) params.serviceName = serviceName
  if (branchId) params.branchId = branchId
  if (excludeAppointmentId) params.excludeAppointmentId = excludeAppointmentId

  const res = await api.get(
    `/api/patient/practitioners/${encodeURIComponent(practitionerId)}/availability`,
    { params, signal }
  )
  return res.data
}

export const createPatientAppointment = async (payload) => {
  const res = await api.post('/api/patient/appointments', payload)
  return res.data
}

export const reschedulePatientAppointment = async (appointmentId, payload) => {
  const res = await api.put(
    `/api/patient/appointments/${encodeURIComponent(appointmentId)}/reschedule`,
    payload
  )
  return res.data
}

export const cancelPatientAppointment = async (appointmentId) => {
  const res = await api.put(
    `/api/patient/appointments/${encodeURIComponent(appointmentId)}/cancel`
  )
  return res.data
}
