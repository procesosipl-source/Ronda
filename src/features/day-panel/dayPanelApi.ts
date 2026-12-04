import { supabase } from '../../lib/supabase'
import { addDays, mendozaInstant } from '../schedule/agendaRules'

export class DayPanelError extends Error {}

const connectionError = 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.'

function toError(error: { code?: string; message: string }): DayPanelError {
  if (error.code === 'P0001') return new DayPanelError(error.message)
  if (error.code === '42501') return new DayPanelError('No tenés permiso para hacer esto en esta institución.')
  return new DayPanelError(connectionError)
}

/**
 * Turnos de un día de Mendoza, de todos los profesionales que la persona puede ver (lo decide RLS).
 * Trae la cobertura vigente del paciente para la columna Cobertura.
 */
export async function listDayAppointments(institutionId: string, date: string) {
  const { data, error } = await supabase
    .from('appointment')
    .select('id, professional_id, starts_at, ends_at, status, is_overbook, confirmed_at, confirmed_via, arrived_at, started_at, finished_at, no_show_at, patient:patient(id, first_name, last_name, chosen_name, document_number, coverage:patient_coverage(valid_to, payer:payer(name))), professional:professional(id, first_name, last_name, user_id, discipline:discipline(code, name)), session_type:session_type(name), site:site(id, name)')
    .eq('institution_id', institutionId)
    .gte('starts_at', mendozaInstant(date, '00:00'))
    .lt('starts_at', mendozaInstant(addDays(date, 1), '00:00'))
    .not('status', 'in', '(cancelled,rescheduled)')
    .order('starts_at')
  if (error !== null) throw new DayPanelError('No pudimos cargar los turnos del día. Revisá tu conexión y volvé a intentar.')
  return data
}
export type PanelAppointment = Awaited<ReturnType<typeof listDayAppointments>>[number]

/** Obra social vigente del paciente, o null si no tiene cargada. */
export function currentPayer(a: PanelAppointment): string | null {
  return a.patient?.coverage.find((c) => c.valid_to === null)?.payer?.name ?? null
}

export type Step = 'confirm' | 'arrive' | 'start' | 'finish' | 'no_show'

/** Avanza el turno un paso (flujo 05). La base controla el permiso y el estado. */
export async function advanceAppointment(institutionId: string, appointmentId: string, step: Step, via?: string) {
  const { data, error } = await supabase.rpc('advance_appointment', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_step: step,
    p_via: via,
  })
  if (error !== null) throw toError(error)
  if (!data) throw new DayPanelError('No tenés permiso para hacer esto con este turno.')
}

/** Deshace el último paso, con motivo. Solo pasos hechos hoy; Atendido no se deshace. */
export async function undoAppointmentStep(institutionId: string, appointmentId: string, reason: string) {
  const { data, error } = await supabase.rpc('undo_appointment_step', {
    p_institution_id: institutionId,
    p_appointment_id: appointmentId,
    p_reason: reason.trim(),
  })
  if (error !== null) throw toError(error)
  if (!data) throw new DayPanelError('No tenés permiso para deshacer este paso.')
}
