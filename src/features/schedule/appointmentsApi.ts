import { supabase } from '../../lib/supabase'
import { mendozaInstant } from './agendaRules'

/** Roles que editan los tipos de sesión (decidido el 04/12/2026). Coincide con la base. */
export const sessionTypeEditorRoles = ['director', 'coordinator', 'administration']

const connectionError = 'No pudimos guardar el turno. Revisá tu conexión y volvé a intentar.'
const noPermission = 'No tenés permiso para dar turnos en esta agenda.'

export class AppointmentError extends Error {}

function toError(error: { code?: string; message: string }, fallback = connectionError): AppointmentError {
  if (error.code === 'P0001') return new AppointmentError(error.message)
  if (error.code === '23505') return new AppointmentError('Ya hay un tipo de sesión con ese nombre.')
  if (error.code === '42501') return new AppointmentError('No tenés permiso para hacer esto en esta institución.')
  return new AppointmentError(fallback)
}

/** Turnos activos de un profesional entre dos días de Mendoza (inclusive). */
export async function listAppointments(institutionId: string, professionalId: string, from: string, to: string) {
  const { data, error } = await supabase
    .from('appointment')
    .select('id, professional_id, starts_at, ends_at, status, is_overbook, overbook_reason, series_id, no_show_by_system, no_show_corrected_at, no_show_correction_reason, patient:patient(id, first_name, last_name, chosen_name), session_type:session_type(name), site:site(id, name)')
    .eq('institution_id', institutionId)
    .eq('professional_id', professionalId)
    .gte('starts_at', mendozaInstant(from, '00:00'))
    .lt('starts_at', mendozaInstant(addOneDay(to), '00:00'))
    .not('status', 'in', '(cancelled,rescheduled)')
    .order('starts_at')
  if (error !== null) throw new AppointmentError('No pudimos cargar los turnos. Revisá tu conexión y volvé a intentar.')
  return data
}
export type Appointment = Awaited<ReturnType<typeof listAppointments>>[number]

function addOneDay(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Próximos turnos de un paciente (desde ahora). */
export async function listPatientUpcoming(institutionId: string, patientId: string) {
  const { data, error } = await supabase
    .from('appointment')
    .select('id, professional_id, starts_at, ends_at, status, is_overbook, series_id, patient:patient(id, first_name, last_name, chosen_name), professional:professional(first_name, last_name, user_id), session_type:session_type(name), site:site(id, name)')
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .gte('starts_at', new Date().toISOString())
    .not('status', 'in', '(cancelled,rescheduled)')
    .order('starts_at')
    .limit(20)
  if (error !== null) throw new AppointmentError('No pudimos cargar los turnos. Revisá tu conexión y volvé a intentar.')
  return data
}
export type PatientAppointment = Awaited<ReturnType<typeof listPatientUpcoming>>[number]

export interface NewAppointment {
  patientId: string
  professionalId: string
  sessionTypeId: string
  date: string
  time: string
  siteId: string | null
  overbookReason: string
  /** 0 = no se repite; 1 o 2 = cada cuántas semanas. */
  frequencyWeeks: number
  until: string
}

export interface SeriesResult {
  created: number
  skipped: { starts_at: string; reason: string }[]
}

/** Da el turno (o la serie). Devuelve cuántos se crearon y cuáles no se pudieron dar. */
export async function createAppointment(institutionId: string, v: NewAppointment): Promise<SeriesResult> {
  const startsAt = mendozaInstant(v.date, v.time)
  const reason = v.overbookReason.trim() === '' ? undefined : v.overbookReason.trim()
  if (v.frequencyWeeks === 0) {
    const { data, error } = await supabase.rpc('create_appointment', {
      p_institution_id: institutionId,
      p_patient_id: v.patientId,
      p_professional_id: v.professionalId,
      p_session_type_id: v.sessionTypeId,
      p_starts_at: startsAt,
      p_site_id: v.siteId ?? undefined,
      p_overbook_reason: reason,
    })
    if (error !== null) throw toError(error)
    if (data === null) throw new AppointmentError(noPermission)
    return { created: 1, skipped: [] }
  }
  const { data, error } = await supabase.rpc('create_appointment_series', {
    p_institution_id: institutionId,
    p_patient_id: v.patientId,
    p_professional_id: v.professionalId,
    p_session_type_id: v.sessionTypeId,
    p_first_starts_at: startsAt,
    p_frequency_weeks: v.frequencyWeeks,
    p_until: v.until,
    p_site_id: v.siteId ?? undefined,
    p_overbook_reason: reason,
  })
  if (error !== null) throw toError(error)
  if (data === null) throw new AppointmentError(noPermission)
  return data as unknown as SeriesResult
}

// ---------------------------------------------------------------------------
// Tipos de sesión
// ---------------------------------------------------------------------------
export async function listSessionTypes(institutionId: string) {
  const { data, error } = await supabase
    .from('session_type')
    .select('id, name, sort_order')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('sort_order')
    .order('name')
  if (error !== null) throw new AppointmentError('No pudimos cargar los tipos de sesión. Revisá tu conexión y volvé a intentar.')
  return data
}
export type SessionType = Awaited<ReturnType<typeof listSessionTypes>>[number]

export async function saveSessionType(institutionId: string, name: string, sessionTypeId?: string) {
  const clean = name.trim()
  if (clean === '') throw new AppointmentError('Escribí el nombre.')
  const { error } =
    sessionTypeId === undefined
      ? await supabase.from('session_type').insert({ institution_id: institutionId, name: clean })
      : await supabase.from('session_type').update({ name: clean }).eq('institution_id', institutionId).eq('id', sessionTypeId)
  if (error !== null) throw toError(error, 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.')
}

/** Dar de baja: deja de ofrecerse para turnos nuevos; los turnos que ya lo usan no cambian. */
export async function deactivateSessionType(institutionId: string, sessionTypeId: string) {
  const { error } = await supabase
    .from('session_type')
    .update({ deleted_at: new Date().toISOString() })
    .eq('institution_id', institutionId)
    .eq('id', sessionTypeId)
  if (error !== null) throw toError(error, 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.')
}

// ---------------------------------------------------------------------------
// Cancelar y reprogramar (flujo 06). La base valida el estado, el motivo y los permisos.
// ---------------------------------------------------------------------------

/** Cancela el turno. `byInstitution`: lo decidió la clínica (true) o lo pidió el paciente (false). */
export async function cancelAppointment(institutionId: string, appointmentId: string, reason: string, byInstitution: boolean) {
  const { data, error } = await supabase.rpc('cancel_appointment', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_reason: reason.trim(),
    p_by_institution: byInstitution,
  })
  if (error !== null) throw toError(error, 'No pudimos cancelar el turno. Revisá tu conexión y volvé a intentar.')
  if (!data) throw new AppointmentError('No tenés permiso para cancelar turnos en esta agenda.')
}

/** Pasa el turno a otro día u hora. El original queda Reprogramado; el nuevo, Programado. */
export async function rescheduleAppointment(
  institutionId: string,
  appointmentId: string,
  v: { date: string; time: string; siteId: string | null; overbookReason: string },
) {
  const reason = v.overbookReason.trim()
  const { data, error } = await supabase.rpc('reschedule_appointment', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_new_starts_at: mendozaInstant(v.date, v.time),
    p_site_id: v.siteId ?? undefined,
    p_overbook_reason: reason === '' ? undefined : reason,
  })
  if (error !== null) throw toError(error, 'No pudimos reprogramar el turno. Revisá tu conexión y volvé a intentar.')
  if (data === null) throw new AppointmentError('No tenés permiso para reprogramar turnos en esta agenda.')
}
