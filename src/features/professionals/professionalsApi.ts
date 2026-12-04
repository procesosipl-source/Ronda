import { supabase } from '../../lib/supabase'
import { professionalRow, type CareTeamValues, type ProfessionalValues } from './professionalForms'

/**
 * Roles que mantienen profesionales y horarios y arman equipos tratantes (decidido el 04/12/2026).
 * Coincide con private.can_manage_professionals en la base: esto solo decide qué botones se muestran.
 */
export const professionalEditorRoles = ['director', 'coordinator', 'administration']

const connectionError = 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.'
const noPermission = 'No tenés permiso para hacer esto en esta institución.'

export class ProfessionalError extends Error {}

/** Errores de la base: los de las funciones del servidor (P0001) ya vienen en español. */
function toError(error: { code?: string; message: string }): ProfessionalError {
  if (error.code === 'P0001') return new ProfessionalError(error.message)
  if (error.code === '23505') return new ProfessionalError('Ya hay un profesional con esa matrícula.')
  if (error.code === '42501') return new ProfessionalError(noPermission)
  return new ProfessionalError(connectionError)
}

const professionalColumns =
  'id, first_name, last_name, appointment_minutes, license_kind, license_province, license_number, phone, email, user_id, discipline_id, discipline:discipline(code, name), user:user_profile(full_name)'

export async function listProfessionals(institutionId: string) {
  const { data, error } = await supabase
    .from('professional')
    .select(professionalColumns)
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('last_name')
    .order('first_name')
  if (error !== null) throw new ProfessionalError('No pudimos cargar los profesionales. Revisá tu conexión y volvé a intentar.')
  return data
}
export type Professional = Awaited<ReturnType<typeof listProfessionals>>[number]

export async function getProfessional(institutionId: string, professionalId: string) {
  const { data, error } = await supabase
    .from('professional')
    .select(professionalColumns)
    .eq('institution_id', institutionId)
    .eq('id', professionalId)
    .is('deleted_at', null)
    .maybeSingle()
  if (error !== null) throw new ProfessionalError('No pudimos cargar el profesional. Revisá tu conexión y volvé a intentar.')
  return data
}

/** Guarda un profesional nuevo (devuelve su id) o los cambios de uno existente. */
export async function saveProfessional(institutionId: string, values: ProfessionalValues, professionalId?: string): Promise<string> {
  const row = professionalRow(values)
  if (professionalId === undefined) {
    const { data, error } = await supabase.from('professional').insert({ ...row, institution_id: institutionId }).select('id').single()
    if (error !== null) throw toError(error)
    return data.id
  }
  const { error } = await supabase.from('professional').update(row).eq('institution_id', institutionId).eq('id', professionalId)
  if (error !== null) throw toError(error)
  return professionalId
}

/** Dar de baja: la base lo rechaza si todavía integra equipos, y cierra sus horarios. */
export async function deactivateProfessional(institutionId: string, professionalId: string) {
  const { error } = await supabase
    .from('professional')
    .update({ deleted_at: new Date().toISOString() })
    .eq('institution_id', institutionId)
    .eq('id', professionalId)
  if (error !== null) throw toError(error)
}

export async function listDisciplines(institutionId: string) {
  const { data, error } = await supabase
    .from('discipline')
    .select('id, code, name')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('sort_order')
    .order('name')
  if (error !== null) throw new ProfessionalError('No pudimos cargar las disciplinas. Revisá tu conexión y volvé a intentar.')
  return data
}

export async function listSites(institutionId: string) {
  const { data, error } = await supabase
    .from('site')
    .select('id, name')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('name')
  if (error !== null) throw new ProfessionalError('No pudimos cargar las sedes. Revisá tu conexión y volvé a intentar.')
  return data
}

// ---------------------------------------------------------------------------
// Usuario vinculado
// ---------------------------------------------------------------------------

/** Personas con el rol Profesional en la institución: son las que se pueden vincular a una ficha. */
export async function listProfessionalUsers(institutionId: string) {
  const { data, error } = await supabase
    .from('membership')
    .select('user_id, user:user_profile(full_name), role:role!inner(code)')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .eq('role.code', 'professional')
  if (error !== null) throw new ProfessionalError('No pudimos cargar los usuarios. Revisá tu conexión y volvé a intentar.')
  return data
    .map((m) => ({ userId: m.user_id, fullName: m.user?.full_name ?? 'Sin nombre' }))
    .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
}

/** Vincula el usuario (o lo desvincula, con null). Queda en la auditoría. */
export async function linkProfessionalUser(institutionId: string, professionalId: string, userId: string | null) {
  const { data, error } = await supabase.rpc('link_professional_user', {
    p_institution_id: institutionId,
    p_professional_id: professionalId,
    p_user_id: userId as string,
  })
  if (error !== null) throw toError(error)
  if (!data) throw new ProfessionalError(noPermission)
}

// ---------------------------------------------------------------------------
// Horarios
// ---------------------------------------------------------------------------

/** Horarios vigentes o futuros (los quitados no se muestran; quedan en la base). */
export async function listSchedules(institutionId: string, professionalId: string, today: string) {
  const { data, error } = await supabase
    .from('schedule_template')
    .select('id, weekday, start_time, end_time, valid_from, valid_to, site:site(name)')
    .eq('institution_id', institutionId)
    .eq('professional_id', professionalId)
    .or(`valid_to.is.null,valid_to.gt.${today}`)
    .order('weekday')
    .order('start_time')
  if (error !== null) throw new ProfessionalError('No pudimos cargar los horarios. Revisá tu conexión y volvé a intentar.')
  return data.filter((row) => row.valid_to === null || row.valid_to > row.valid_from)
}
export type Schedule = Awaited<ReturnType<typeof listSchedules>>[number]

export async function addSchedule(
  institutionId: string,
  professionalId: string,
  values: { siteId: string; weekday: number; startTime: string; endTime: string; validFrom: string },
) {
  const { data, error } = await supabase.rpc('add_schedule_template', {
    p_institution_id: institutionId,
    p_professional_id: professionalId,
    p_site_id: values.siteId,
    p_weekday: values.weekday,
    p_start_time: values.startTime,
    p_end_time: values.endTime,
    p_valid_from: values.validFrom,
  })
  if (error !== null) throw toError(error)
  if (data === null) throw new ProfessionalError(noPermission)
}

export async function endSchedule(institutionId: string, templateId: string, validTo: string) {
  const { data, error } = await supabase.rpc('end_schedule_template', {
    p_institution_id: institutionId,
    p_template_id: templateId,
    p_valid_to: validTo,
  })
  if (error !== null) throw toError(error)
  if (!data) throw new ProfessionalError(noPermission)
}

// ---------------------------------------------------------------------------
// Equipo tratante
// ---------------------------------------------------------------------------

/** Equipo de un paciente: vigentes y anteriores, del más nuevo al más viejo. */
export async function listCareTeam(institutionId: string, patientId: string) {
  const { data, error } = await supabase
    .from('care_team_member')
    .select('id, team_role, valid_from, valid_to, end_reason, professional:professional(id, first_name, last_name, discipline:discipline(code, name))')
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false })
  if (error !== null) throw new ProfessionalError('No pudimos cargar el equipo tratante. Revisá tu conexión y volvé a intentar.')
  return data
}
export type CareTeamMember = Awaited<ReturnType<typeof listCareTeam>>[number]

/** Pacientes que un profesional tiene hoy en sus equipos. */
export async function listProfessionalPatients(institutionId: string, professionalId: string) {
  const { data, error } = await supabase
    .from('care_team_member')
    .select('id, team_role, valid_from, patient:patient(id, first_name, last_name, chosen_name)')
    .eq('institution_id', institutionId)
    .eq('professional_id', professionalId)
    .is('valid_to', null)
  if (error !== null) throw new ProfessionalError('No pudimos cargar los pacientes. Revisá tu conexión y volvé a intentar.')
  return data
}

export async function addCareTeamMember(institutionId: string, patientId: string, values: CareTeamValues) {
  const { data, error } = await supabase.rpc('add_care_team_member', {
    p_institution_id: institutionId,
    p_patient_id: patientId,
    p_professional_id: values.professionalId,
    p_team_role: values.teamRole,
    p_valid_from: values.validFrom,
  })
  if (error !== null) throw toError(error)
  if (data === null) throw new ProfessionalError(noPermission)
}

export async function endCareTeamMember(institutionId: string, memberId: string, reason: string) {
  const { data, error } = await supabase.rpc('end_care_team_member', {
    p_institution_id: institutionId,
    p_member_id: memberId,
    p_reason: reason,
  })
  if (error !== null) throw toError(error)
  if (!data) throw new ProfessionalError(noPermission)
}

/** Horarios vigentes o futuros de todos los profesionales, para el resumen de la lista. */
export async function listAllSchedules(institutionId: string, today: string) {
  const { data, error } = await supabase
    .from('schedule_template')
    .select('professional_id, weekday, start_time, end_time, valid_from, valid_to, site:site(name)')
    .eq('institution_id', institutionId)
    .or(`valid_to.is.null,valid_to.gt.${today}`)
  if (error !== null) throw new ProfessionalError('No pudimos cargar los horarios. Revisá tu conexión y volvé a intentar.')
  return data.filter((row) => row.valid_to === null || row.valid_to > row.valid_from)
}
