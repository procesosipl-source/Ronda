import { supabase } from '../../lib/supabase'
import type { NursingControl, VitalSign } from './nursingRules'

export class NursingError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

function toError(error: { code?: string; message: string }, fallback: string): NursingError {
  if (error.code === 'P0001' || error.code === '42501') return new NursingError(error.message)
  return new NursingError(`${fallback} ${connectionError}`)
}

export interface ControlValues {
  systolic: number | null
  diastolic: number | null
  temperature: number | null
  heartRate: number | null
  spo2: number | null
  note: string
  takenAt: string | null
}

export async function recordNursingControl(institutionId: string, patientId: string, v: ControlValues): Promise<{ outOfRange: VitalSign[] }> {
  const { data, error } = await supabase.rpc('record_nursing_control', {
    p_institution_id: institutionId,
    p_patient_id: patientId,
    p_systolic: v.systolic ?? undefined,
    p_diastolic: v.diastolic ?? undefined,
    p_temperature: v.temperature ?? undefined,
    p_heart_rate: v.heartRate ?? undefined,
    p_spo2: v.spo2 ?? undefined,
    p_note: v.note,
    p_taken_at: v.takenAt ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos firmar el control.')
  if (data === null) throw new NursingError('Los controles los firma Enfermería, de pacientes internados.')
  return data as unknown as { outOfRange: VitalSign[] }
}

export async function patientNursingControls(institutionId: string, patientId: string): Promise<{ canRecord: boolean; controls: NursingControl[] } | null> {
  const { data, error } = await supabase.rpc('patient_nursing_controls', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw toError(error, 'No pudimos cargar los controles.')
  return data as unknown as { canRecord: boolean; controls: NursingControl[] } | null
}

export interface OverviewPatient {
  patientId: string
  patientName: string
  bed: string | null
  last: NursingControl | null
  alerts: NursingControl[]
}

export async function nursingOverview(institutionId: string): Promise<{ canRecord: boolean; patients: OverviewPatient[] } | null> {
  const { data, error } = await supabase.rpc('nursing_overview', { p_institution_id: institutionId })
  if (error !== null) throw toError(error, 'No pudimos cargar los controles.')
  return data as unknown as { canRecord: boolean; patients: OverviewPatient[] } | null
}

export async function listVitalRanges(institutionId: string) {
  const { data, error } = await supabase.from('vital_sign_range').select('id, sign, min_value, max_value').eq('institution_id', institutionId)
  if (error !== null) throw new NursingError(`No pudimos cargar los rangos. ${connectionError}`)
  return data
}

export async function saveVitalRange(institutionId: string, sign: string, min: number | null, max: number | null) {
  const { data, error } = await supabase.rpc('save_vital_sign_range', { p_institution_id: institutionId, p_sign: sign, p_min: min ?? undefined, p_max: max ?? undefined })
  if (error !== null) throw toError(error, 'No pudimos guardar el rango.')
  if (!data) throw new NursingError('Los rangos los cambia Dirección.')
}
