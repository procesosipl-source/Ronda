import { supabase } from '../../lib/supabase'
import type { ServiceResolution } from './coverageRules'

export class CoverageError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

function toError(error: { code?: string; message: string }, fallback: string): CoverageError {
  if (error.code === 'P0001') return new CoverageError(error.message)
  return new CoverageError(`${fallback} ${connectionError}`)
}

export async function listCoverageRules(institutionId: string) {
  const { data, error } = await supabase
    .from('coverage_rule')
    .select(
      'id, position, payer_operator, payer_id, modality, min_weekly_frequency, result_kind, service_id, payer:payer(name), service:service(name), statuses:coverage_rule_status(status_id, status:patient_status(name))',
    )
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('position')
  if (error !== null) throw new CoverageError(`No pudimos cargar las reglas de cobertura. ${connectionError}`)
  return data
}
export type CoverageRule = Awaited<ReturnType<typeof listCoverageRules>>[number]

export async function listPatientStatuses(institutionId: string) {
  const { data, error } = await supabase
    .from('patient_status')
    .select('id, name, sort_order, service_id, is_billable')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('sort_order')
  if (error !== null) throw new CoverageError(`No pudimos cargar los estados. ${connectionError}`)
  return data
}
export type PatientStatusRow = Awaited<ReturnType<typeof listPatientStatuses>>[number]

export interface RuleValues {
  payerOperator: string
  payerId: string
  statusIds: string[]
  modality: string
  minWeeklyFrequency: number | null
  resultKind: string
  serviceId: string
}

export async function saveCoverageRule(institutionId: string, v: RuleValues, ruleId?: string) {
  const { data, error } = await supabase.rpc('save_coverage_rule', {
    p_institution_id: institutionId,
    p_payer_operator: v.payerOperator,
    p_payer_id: v.payerOperator === 'any' ? (null as unknown as string) : v.payerId,
    p_status_ids: v.statusIds,
    p_modality: v.modality,
    p_min_weekly_frequency: v.minWeeklyFrequency as number,
    p_result_kind: v.resultKind,
    p_service_id: v.resultKind === 'service' ? v.serviceId : (null as unknown as string),
    p_rule_id: ruleId,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la regla.')
  if (data === null) throw new CoverageError('Las reglas de cobertura las edita Dirección.')
}

export async function deleteCoverageRule(institutionId: string, ruleId: string) {
  const { data, error } = await supabase.rpc('delete_coverage_rule', { p_institution_id: institutionId, p_rule_id: ruleId })
  if (error !== null) throw toError(error, 'No pudimos quitar la regla.')
  if (!data) throw new CoverageError('Las reglas de cobertura las edita Dirección.')
}

export async function moveCoverageRule(institutionId: string, ruleId: string, direction: -1 | 1) {
  const { error } = await supabase.rpc('move_coverage_rule', { p_institution_id: institutionId, p_rule_id: ruleId, p_direction: direction })
  if (error !== null) throw toError(error, 'No pudimos mover la regla.')
}

export async function setStatusBilling(institutionId: string, statusId: string, serviceId: string | null, isBillable: boolean) {
  const { data, error } = await supabase.rpc('set_patient_status_billing', {
    p_institution_id: institutionId,
    p_status_id: statusId,
    p_service_id: serviceId as string,
    p_is_billable: isBillable,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar el estado.')
  if (!data) throw new CoverageError('Los estados los configura Dirección.')
}

export interface PatientService extends ServiceResolution {
  date: string
  payerName: string | null
  statusName: string | null
  modality: string
  weeklyFrequency: number
  exception: { id: string; reason: string; validFrom: string; createdBy: string | null } | null
}

/** Qué prestación le corresponde hoy al paciente. null: quien mira no tiene permiso. */
export async function patientService(institutionId: string, patientId: string): Promise<PatientService | null> {
  const { data, error } = await supabase.rpc('patient_service_on', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw new CoverageError(`No pudimos calcular la prestación. ${connectionError}`)
  return data as PatientService | null
}

export async function setCoverageException(institutionId: string, patientId: string, v: { serviceId: string; reason: string; validFrom: string }) {
  const { data, error } = await supabase.rpc('set_coverage_exception', {
    p_institution_id: institutionId,
    p_patient_id: patientId,
    p_service_id: v.serviceId,
    p_reason: v.reason,
    p_valid_from: v.validFrom,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la excepción.')
  if (data === null) throw new CoverageError('Las excepciones las cargan Dirección y Administración.')
}

export async function endCoverageException(institutionId: string, exceptionId: string, reason: string) {
  const { data, error } = await supabase.rpc('end_coverage_exception', { p_institution_id: institutionId, p_exception_id: exceptionId, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos terminar la excepción.')
  if (!data) throw new CoverageError('Las excepciones las cargan Dirección y Administración.')
}
