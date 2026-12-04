import { supabase } from '../../lib/supabase'

/** Roles que ven la agenda de todos (decidido el 04/12/2026). Coincide con private.can_view_agenda. */
export const agendaViewerRoles = ['director', 'coordinator', 'administration', 'reception']

const connectionError = 'No pudimos cargar la agenda. Revisá tu conexión y volvé a intentar.'

export class AgendaError extends Error {}

/** Franjas del profesional entre dos fechas (inclusive). La base decide si se pueden ver. */
export async function getAvailability(institutionId: string, professionalId: string, from: string, to: string) {
  const { data, error } = await supabase.rpc('professional_availability', {
    p_institution_id: institutionId,
    p_professional_id: professionalId,
    p_from: from,
    p_to: to,
  })
  if (error !== null) throw new AgendaError(error.code === 'P0001' ? error.message : connectionError)
  return data
}
export type Slot = Awaited<ReturnType<typeof getAvailability>>[number]

/** Ficha de profesional vinculada a la persona que entró, si tiene. */
export async function getMyProfessional(institutionId: string, userId: string) {
  const { data, error } = await supabase
    .from('professional')
    .select('id, first_name, last_name, appointment_minutes, discipline:discipline(code, name)')
    .eq('institution_id', institutionId)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .maybeSingle()
  if (error !== null) throw new AgendaError(connectionError)
  return data
}

/** Duración de los turnos de la institución, en minutos. */
export async function getDefaultAppointmentMinutes(institutionId: string): Promise<number> {
  const { data, error } = await supabase
    .from('institution_setting')
    .select('default_appointment_minutes')
    .eq('institution_id', institutionId)
    .single()
  if (error !== null) throw new AgendaError('No pudimos cargar la configuración. Revisá tu conexión y volvé a intentar.')
  return data.default_appointment_minutes
}

/** Cambia la duración de la institución. Solo Dirección; queda en la auditoría. */
export async function setDefaultAppointmentMinutes(institutionId: string, minutes: number) {
  const { data, error } = await supabase.rpc('set_default_appointment_minutes', { p_institution_id: institutionId, p_minutes: minutes })
  if (error !== null) {
    throw new AgendaError(error.code === 'P0001' ? error.message : 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.')
  }
  if (!data) throw new AgendaError('Solo Dirección cambia la duración de los turnos.')
}
