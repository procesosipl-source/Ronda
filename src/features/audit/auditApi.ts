import { supabase } from '../../lib/supabase'
import { displayName } from '../patients/patientRules'

export const auditPageSize = 50

export interface AuditFilters {
  actionId: string
  /** Persona que hizo la acción. */
  userId: string
  /** Paciente sobre el que se hizo: las acciones clínicas se registran con el paciente como registro afectado. */
  patientId: string
}

/** Una página de la auditoría, con el nombre de cada paciente afectado. Solo Dirección recibe filas (RLS). */
export async function listAuditLog(institutionId: string, filters: AuditFilters, page: number) {
  let query = supabase
    .from('audit_log')
    .select('id, occurred_at, user_name, role_codes, entity, record_id, details, action:audit_action(code, name)', { count: 'exact' })
    .eq('institution_id', institutionId)
    .order('occurred_at', { ascending: false })
    .range(page * auditPageSize, page * auditPageSize + auditPageSize - 1)
  if (filters.actionId !== '') query = query.eq('action_id', filters.actionId)
  if (filters.userId !== '') query = query.eq('user_id', filters.userId)
  if (filters.patientId !== '') query = query.eq('entity', 'patient').eq('record_id', filters.patientId)
  const { data, error, count } = await query
  if (error !== null) throw error

  const patientIds = [...new Set(data.filter((row) => row.entity === 'patient' && row.record_id !== null).map((row) => row.record_id as string))]
  const names = new Map<string, string>()
  if (patientIds.length > 0) {
    const patients = await supabase.from('patient').select('id, first_name, last_name, chosen_name').eq('institution_id', institutionId).in('id', patientIds)
    if (patients.error !== null) throw patients.error
    for (const p of patients.data) names.set(p.id, displayName(p))
  }
  return {
    rows: data.map((row) => ({ ...row, patientName: row.entity === 'patient' && row.record_id !== null ? (names.get(row.record_id) ?? null) : null })),
    total: count ?? 0,
  }
}

/** Personas que aparecen en la auditoría, aunque ya no sean miembros. Ordenadas por nombre. */
export async function listAuditPeople(institutionId: string) {
  const { data, error } = await supabase.rpc('audit_people', { p_institution_id: institutionId })
  if (error !== null) throw error
  return [...data].sort((a, b) => (a.user_name ?? '').localeCompare(b.user_name ?? '', 'es'))
}
