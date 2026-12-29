import { supabase } from '../../lib/supabase'
import type { PatientMedication } from './medicationRules'

export class MedicationError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'
const prescribeDenied = 'La medicación la indican Dirección y los profesionales del equipo tratante que indican medicación.'

function toError(error: { code?: string; message: string }, fallback: string): MedicationError {
  if (error.code === 'P0001' || error.code === '42501') return new MedicationError(error.message)
  return new MedicationError(`${fallback} ${connectionError}`)
}

export async function listMedications(institutionId: string) {
  const { data, error } = await supabase
    .from('medication')
    .select('id, name, presentation')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('name')
  if (error !== null) throw new MedicationError(`No pudimos cargar los medicamentos. ${connectionError}`)
  return data
}
export type Medication = Awaited<ReturnType<typeof listMedications>>[number]

export async function listRoutes(institutionId: string) {
  const { data, error } = await supabase
    .from('medication_route')
    .select('id, code, name')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('sort_order')
  if (error !== null) throw new MedicationError(`No pudimos cargar las vías. ${connectionError}`)
  return data
}

/** Profesionales de disciplinas que indican medicación (para que Dirección elija quién indica). */
export async function listPrescribers(institutionId: string) {
  const [disciplines, professionals] = await Promise.all([
    supabase.from('discipline').select('id').eq('institution_id', institutionId).eq('can_prescribe', true).is('deleted_at', null),
    supabase.from('professional').select('id, first_name, last_name, discipline_id').eq('institution_id', institutionId).is('deleted_at', null).order('last_name'),
  ])
  if (disciplines.error !== null || professionals.error !== null) throw new MedicationError(`No pudimos cargar los profesionales. ${connectionError}`)
  const ids = new Set(disciplines.data.map((d) => d.id))
  return professionals.data.filter((p) => ids.has(p.discipline_id))
}

export async function saveMedication(institutionId: string, name: string, presentation: string) {
  const { data, error } = await supabase.rpc('save_medication', { p_institution_id: institutionId, p_name: name, p_presentation: presentation })
  if (error !== null) throw toError(error, 'No pudimos guardar el medicamento.')
  if (data === null) throw new MedicationError('El catálogo lo cargan Dirección y quienes indican medicación.')
  return data
}

export interface OrderValues {
  dose: string
  routeId: string
  times: string[]
  isPrn: boolean
  prnIndication: string
  instructions: string
  prescriberId: string | null
}

export async function prescribeMedication(institutionId: string, patientId: string, medicationId: string, v: OrderValues) {
  const { data, error } = await supabase.rpc('prescribe_medication', {
    p_institution_id: institutionId,
    p_patient_id: patientId,
    p_medication_id: medicationId,
    p_dose: v.dose,
    p_route_id: v.routeId,
    p_times: v.times,
    p_is_prn: v.isPrn,
    p_prn_indication: v.prnIndication,
    p_instructions: v.instructions,
    p_prescriber_id: v.prescriberId ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos indicar la medicación.')
  if (data === null) throw new MedicationError(prescribeDenied)
}

export async function changeMedicationOrder(institutionId: string, orderId: string, v: OrderValues) {
  const { data, error } = await supabase.rpc('change_medication_order', {
    p_institution_id: institutionId,
    p_order_id: orderId,
    p_dose: v.dose,
    p_route_id: v.routeId,
    p_times: v.times,
    p_is_prn: v.isPrn,
    p_prn_indication: v.prnIndication,
    p_instructions: v.instructions,
    p_prescriber_id: v.prescriberId ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos cambiar el esquema.')
  if (data === null) throw new MedicationError(prescribeDenied)
}

export async function suspendMedicationOrder(institutionId: string, orderId: string, reason: string) {
  const { data, error } = await supabase.rpc('suspend_medication_order', { p_institution_id: institutionId, p_order_id: orderId, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos suspender el esquema.')
  if (!data) throw new MedicationError(prescribeDenied)
}

export async function patientMedication(institutionId: string, patientId: string): Promise<PatientMedication | null> {
  const { data, error } = await supabase.rpc('patient_medication', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw toError(error, 'No pudimos cargar la medicación.')
  return data as unknown as PatientMedication | null
}

/** Esquemas vigentes de los internados que la persona ve (la base filtra con RLS). */
export async function currentInpatientOrders(institutionId: string) {
  const { data, error } = await supabase
    .from('medication_order')
    .select('id, patient_id, dose, is_prn, prn_indication, version, medication(name, presentation), medication_route(code), times:medication_order_time(time_of_day)')
    .eq('institution_id', institutionId)
    .is('valid_to', null)
    .not('admission_id', 'is', null)
  if (error !== null) throw new MedicationError(`No pudimos cargar los esquemas. ${connectionError}`)
  return data
}
