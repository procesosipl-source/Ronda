import { supabase } from '../../lib/supabase'

export class GroupError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

/** Roles que crean actividades e inscriben (además del coordinador del grupo). Coincide con private.can_manage_groups. */
export const groupManagerRoles = ['director', 'coordinator', 'administration']

function toError(error: { code?: string; message: string }, fallback: string): GroupError {
  if (error.code === 'P0001' || error.code === '23514') return new GroupError(error.message)
  return new GroupError(`${fallback} ${connectionError}`)
}

const activityColumns =
  'id, name, weekday, start_time, deleted_at, professional_id, site:site(name), coordinator:professional(id, first_name, last_name, user_id)'

/** Actividades grupales que la persona ve (la base decide cuáles). Las vigentes primero. */
export async function listGroupActivities(institutionId: string) {
  const { data, error } = await supabase
    .from('group_activity')
    .select(activityColumns)
    .eq('institution_id', institutionId)
    .order('deleted_at', { ascending: true, nullsFirst: true })
    .order('name')
  if (error !== null) throw new GroupError(`No pudimos cargar las actividades. ${connectionError}`)
  return data
}
export type GroupActivity = Awaited<ReturnType<typeof listGroupActivities>>[number]

export async function getGroupActivity(institutionId: string, activityId: string) {
  const { data, error } = await supabase.from('group_activity').select(activityColumns).eq('institution_id', institutionId).eq('id', activityId).maybeSingle()
  if (error !== null) throw new GroupError(`No pudimos cargar la actividad. ${connectionError}`)
  return data
}

export async function saveGroupActivity(
  institutionId: string,
  v: { name: string; professionalId: string; siteId: string | null; weekday: number | null; startTime: string | null; activityId?: string | undefined },
): Promise<string> {
  const { data, error } = await supabase.rpc('save_group_activity', {
    p_institution_id: institutionId,
    p_name: v.name,
    p_professional_id: v.professionalId,
    p_site_id: v.siteId ?? undefined,
    p_weekday: v.weekday ?? undefined,
    p_start_time: v.startTime ?? undefined,
    p_activity_id: v.activityId,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la actividad.')
  if (data === null) throw new GroupError('Crean actividades Dirección, Coordinación y Administración.')
  return data
}

export async function endGroupActivity(institutionId: string, activityId: string) {
  const { data, error } = await supabase.rpc('end_group_activity', { p_institution_id: institutionId, p_activity_id: activityId })
  if (error !== null) throw toError(error, 'No pudimos finalizar la actividad.')
  if (!data) throw new GroupError('Finalizan actividades Dirección, Coordinación y Administración.')
}

/** Inscripciones de la actividad que la persona ve (vigentes y terminadas). */
export async function listEnrollments(institutionId: string, activityId: string) {
  const { data, error } = await supabase
    .from('group_enrollment')
    .select('id, patient_id, valid_from, valid_to, end_reason, patient:patient(id, first_name, last_name, chosen_name)')
    .eq('institution_id', institutionId)
    .eq('group_activity_id', activityId)
    .order('valid_to', { ascending: true, nullsFirst: true })
    .order('valid_from')
  if (error !== null) throw new GroupError(`No pudimos cargar los inscriptos. ${connectionError}`)
  return data
}
export type GroupEnrollment = Awaited<ReturnType<typeof listEnrollments>>[number]

export async function enrollPatient(institutionId: string, activityId: string, patientId: string) {
  const { data, error } = await supabase.rpc('enroll_in_group', { p_institution_id: institutionId, p_activity_id: activityId, p_patient_id: patientId })
  if (error !== null) throw toError(error, 'No pudimos inscribir al paciente.')
  if (!data) throw new GroupError('Inscriben Dirección, Coordinación, Administración y quien coordina el grupo.')
}

export async function endEnrollment(institutionId: string, enrollmentId: string, reason: string) {
  const { data, error } = await supabase.rpc('end_group_enrollment', { p_institution_id: institutionId, p_enrollment_id: enrollmentId, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos dar de baja la inscripción.')
  if (!data) throw new GroupError('Dan de baja Dirección, Coordinación, Administración y quien coordina el grupo.')
}

/** Encuentros de la actividad: los ven su coordinador, Dirección y Coordinación. */
export async function listGroupSessions(institutionId: string, activityId: string) {
  const { data, error } = await supabase
    .from('group_session')
    .select('id, session_date, topic, observation, signed_at, signed_professional_name, content_hash, attendance(patient_id, present)')
    .eq('institution_id', institutionId)
    .eq('group_activity_id', activityId)
    .is('deleted_at', null)
    .order('session_date', { ascending: false })
  if (error !== null) throw new GroupError(`No pudimos cargar los encuentros. ${connectionError}`)
  return data
}
export type GroupSession = Awaited<ReturnType<typeof listGroupSessions>>[number]

/** Guarda el borrador del encuentro de ese día con su asistencia. Devuelve su id. */
export async function saveGroupSession(
  institutionId: string,
  v: { activityId: string; sessionDate: string; topic: string; observation: string; present: string[]; absent: string[] },
): Promise<string> {
  const { data, error } = await supabase.rpc('save_group_session', {
    p_institution_id: institutionId,
    p_activity_id: v.activityId,
    p_session_date: v.sessionDate,
    p_topic: v.topic,
    p_observation: v.observation,
    p_present: v.present,
    p_absent: v.absent,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar el encuentro.')
  if (data === null) throw new GroupError('Toma asistencia solo quien coordina el grupo.')
  return data
}

/** Firma el encuentro: crea una evolución por cada presente. Devuelve cuántas. */
export async function signGroupSession(institutionId: string, sessionId: string): Promise<number> {
  const { data, error } = await supabase.rpc('sign_group_session', { p_institution_id: institutionId, p_session_id: sessionId })
  if (error !== null) throw toError(error, 'No pudimos firmar el encuentro.')
  if (data === null) throw new GroupError('Firma solo quien coordina el grupo.')
  return data
}
