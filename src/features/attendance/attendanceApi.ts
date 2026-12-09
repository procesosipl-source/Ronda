import { supabase } from '../../lib/supabase'
import { mendozaInstant } from '../schedule/agendaRules'

export class AttendanceError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

/** Turnos pasados del paciente desde `from` (AAAA-MM-DD, Mendoza): atendidos, ausentes y cancelados, del más nuevo al más viejo. */
export async function listPatientHistory(institutionId: string, patientId: string, from: string) {
  const { data, error } = await supabase
    .from('appointment')
    .select('id, professional_id, starts_at, ends_at, status, is_overbook, cancelled_by_institution, cancel_reason, no_show_by_system, no_show_corrected_at, no_show_correction_reason, patient:patient(id, first_name, last_name, chosen_name), professional:professional(first_name, last_name, user_id), session_type:session_type(name), site:site(id, name)')
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .gte('starts_at', mendozaInstant(from, '00:00'))
    .lte('starts_at', new Date().toISOString())
    .in('status', ['attended', 'no_show', 'cancelled'])
    .order('starts_at', { ascending: false })
    .limit(200)
  if (error !== null) throw new AttendanceError(`No pudimos cargar la asistencia. ${connectionError}`)
  return data
}
export type HistoryRow = Awaited<ReturnType<typeof listPatientHistory>>[number]

export interface AttendanceSettings {
  dayCloseTime: string
  correctionDays: number
}

/** Hora de cierre del día y plazo para corregir ausentes de la institución. */
export async function getAttendanceSettings(institutionId: string): Promise<AttendanceSettings> {
  const { data, error } = await supabase
    .from('institution_setting')
    .select('day_close_time, no_show_correction_days')
    .eq('institution_id', institutionId)
    .single()
  if (error !== null) throw new AttendanceError(`No pudimos cargar la configuración. ${connectionError}`)
  return { dayCloseTime: data.day_close_time.slice(0, 5), correctionDays: data.no_show_correction_days }
}

/** Cambia la hora de cierre y el plazo. Solo Dirección; queda en la auditoría. */
export async function setAttendanceSettings(institutionId: string, v: AttendanceSettings) {
  const { data, error } = await supabase.rpc('set_attendance_settings', {
    p_institution_id: institutionId,
    p_day_close_time: v.dayCloseTime,
    p_correction_days: v.correctionDays,
  })
  if (error !== null) throw new AttendanceError(error.code === 'P0001' ? error.message : `No pudimos guardar el cambio. ${connectionError}`)
  if (!data) throw new AttendanceError('Solo Dirección cambia el cierre del día.')
}

/** "Corregir: sí vino": el ausente pasa a Atendido, con motivo. */
export async function correctNoShow(institutionId: string, appointmentId: string, reason: string) {
  const { data, error } = await supabase.rpc('correct_no_show', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_reason: reason.trim(),
  })
  if (error !== null) throw new AttendanceError(error.code === 'P0001' ? error.message : `No pudimos corregir el turno. ${connectionError}`)
  if (!data) throw new AttendanceError('No tenés permiso para corregir turnos de esta agenda.')
}
