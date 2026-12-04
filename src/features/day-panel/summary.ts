import { displayName } from '../patients/patientRules'
import { professionalName } from '../professionals/professionalRules'
import type { AppointmentSummary } from '../schedule/AppointmentActions'
import type { PanelAppointment } from './dayPanelApi'

/** El turno del panel, en la forma que usa el detalle del turno (cancelar, reprogramar). */
export function summaryOf(a: PanelAppointment): AppointmentSummary {
  return {
    id: a.id,
    professionalId: a.professional_id,
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    status: a.status,
    isOverbook: a.is_overbook,
    patientId: a.patient?.id ?? null,
    patientName: a.patient !== null ? displayName(a.patient) : 'Paciente',
    professionalName: a.professional !== null ? professionalName(a.professional) : '',
    sessionTypeName: a.session_type?.name ?? '',
    siteName: a.site?.name ?? '',
  }
}
