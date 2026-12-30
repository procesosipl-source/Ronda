import { supabase } from '../../lib/supabase'
import type { BedRow, DaysWarning } from './inpatientRules'

export class InpatientError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'
const noPermission = 'No tenés permiso para hacer esto.'

function toError(error: { code?: string; message: string }, fallback: string): InpatientError {
  if (error.code === 'P0001' || error.code === '42501') return new InpatientError(error.message)
  return new InpatientError(`${fallback} ${connectionError}`)
}

export async function bedMap(institutionId: string): Promise<BedRow[] | null> {
  const { data, error } = await supabase.rpc('bed_map', { p_institution_id: institutionId })
  if (error !== null) throw toError(error, 'No pudimos cargar las camas.')
  return data as unknown as BedRow[] | null
}

export async function listRooms(institutionId: string) {
  const { data, error } = await supabase
    .from('room')
    .select('id, name, site_id, beds:bed(id, name, deleted_at)')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('name')
  if (error !== null) throw new InpatientError(`No pudimos cargar las habitaciones. ${connectionError}`)
  return data.map((r) => ({ ...r, beds: r.beds.filter((b) => b.deleted_at === null).sort((a, b) => a.name.localeCompare(b.name, 'es')) }))
}
export type Room = Awaited<ReturnType<typeof listRooms>>[number]

export async function saveRoom(institutionId: string, siteId: string, name: string, roomId?: string) {
  const { data, error } = await supabase.rpc('save_room', { p_institution_id: institutionId, p_site_id: siteId, p_name: name, p_room_id: roomId })
  if (error !== null) throw toError(error, 'No pudimos guardar la habitación.')
  if (data === null) throw new InpatientError(noPermission)
}

export async function saveBed(institutionId: string, roomId: string, name: string, bedId?: string) {
  const { data, error } = await supabase.rpc('save_bed', { p_institution_id: institutionId, p_room_id: roomId, p_name: name, p_bed_id: bedId })
  if (error !== null) throw toError(error, 'No pudimos guardar la cama.')
  if (data === null) throw new InpatientError(noPermission)
}

export async function deactivateBed(institutionId: string, bedId: string) {
  const { data, error } = await supabase.rpc('deactivate_bed', { p_institution_id: institutionId, p_bed_id: bedId })
  if (error !== null) throw toError(error, 'No pudimos dar de baja la cama.')
  if (!data) throw new InpatientError(noPermission)
}

export async function admitPatient(
  institutionId: string,
  v: { patientId: string; bedId: string; reason: string; authorizedDays: number | null; kind: string; indicatedBy: string | null },
) {
  const { data, error } = await supabase.rpc('admit_patient', {
    p_institution_id: institutionId,
    p_patient_id: v.patientId,
    p_bed_id: v.bedId,
    p_reason: v.reason,
    p_authorized_days: v.authorizedDays ?? undefined,
    p_admission_kind: v.kind,
    p_indicated_by: v.indicatedBy ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos registrar el ingreso.')
  if (data === null) throw new InpatientError('El ingreso lo registran Dirección y Administración.')
}

export async function transferBed(institutionId: string, admissionId: string, bedId: string) {
  const { data, error } = await supabase.rpc('transfer_bed', { p_institution_id: institutionId, p_admission_id: admissionId, p_bed_id: bedId })
  if (error !== null) throw toError(error, 'No pudimos cambiar de cama.')
  if (!data) throw new InpatientError('El cambio de cama lo hacen Dirección, Administración y Enfermería.')
}

export async function setAuthorizedDays(institutionId: string, admissionId: string, days: number) {
  const { data, error } = await supabase.rpc('set_admission_authorized_days', { p_institution_id: institutionId, p_admission_id: admissionId, p_days: days })
  if (error !== null) throw toError(error, 'No pudimos guardar los días.')
  if (!data) throw new InpatientError(noPermission)
}

export async function requestExtension(institutionId: string, admissionId: string, days: number, reason: string) {
  const { data, error } = await supabase.rpc('request_admission_extension', { p_institution_id: institutionId, p_admission_id: admissionId, p_days: days, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos registrar la prórroga.')
  if (data === null) throw new InpatientError('La prórroga la piden Dirección y Administración.')
}

export async function respondExtension(institutionId: string, extensionId: string, approved: boolean, days: number | null, reason: string) {
  const { data, error } = await supabase.rpc('respond_admission_extension', {
    p_institution_id: institutionId,
    p_extension_id: extensionId,
    p_approved: approved,
    p_days: days ?? undefined,
    p_reason: reason,
  })
  if (error !== null) throw toError(error, 'No pudimos registrar la respuesta.')
  if (!data) throw new InpatientError(noPermission)
}

export async function recordCommunication(institutionId: string, admissionId: string, recipient: string, communicatedAt: string, notes: string) {
  const { data, error } = await supabase.rpc('record_involuntary_communication', {
    p_institution_id: institutionId,
    p_admission_id: admissionId,
    p_recipient: recipient,
    p_communicated_at: communicatedAt,
    p_notes: notes,
  })
  if (error !== null) throw toError(error, 'No pudimos registrar la comunicación.')
  if (data === null) throw new InpatientError(noPermission)
}

export interface DischargeWarnings {
  draftNotes: number
  activeOrders: number
  pendingDoses: number
}

export async function dischargePreview(institutionId: string, admissionId: string): Promise<DischargeWarnings | null> {
  const { data, error } = await supabase.rpc('discharge_preview', { p_institution_id: institutionId, p_admission_id: admissionId })
  if (error !== null) throw toError(error, 'No pudimos revisar lo pendiente.')
  return data as DischargeWarnings | null
}

export async function dischargePatient(institutionId: string, admissionId: string, kind: string, reason: string): Promise<DischargeWarnings> {
  const { data, error } = await supabase.rpc('discharge_patient', { p_institution_id: institutionId, p_admission_id: admissionId, p_kind: kind, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos registrar el egreso.')
  if (data === null) throw new InpatientError('No podés registrar este egreso.')
  return data as unknown as DischargeWarnings
}

export interface PatientAdmission {
  id: string
  admittedAt: string
  kind: 'voluntary' | 'involuntary'
  reason: string
  pendingAuthorization: boolean
  authorizedDays: number | null
  dischargedAt: string | null
  dischargeKind: string | null
  dischargeReason: string | null
  payerName: string | null
  indicatedBy: string | null
  days: { elapsed: number; authorized: number | null; remaining: number | null; warning: DaysWarning }
  bed: { bedName: string; roomName: string } | null
  extensions: { id: string; requestedDays: number; reason: string; status: 'requested' | 'approved' | 'rejected'; approvedDays: number | null; responseReason: string | null; requestedAt: string }[]
  communications: { recipient: string; communicatedAt: string; notes: string | null }[]
}

export async function patientAdmission(institutionId: string, patientId: string): Promise<PatientAdmission | null | undefined> {
  const { data, error } = await supabase.rpc('patient_admission', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw toError(error, 'No pudimos cargar la internación.')
  // undefined: sin permiso. null: nunca estuvo internado.
  if (data === null) return undefined
  return (data as { admission: PatientAdmission | null }).admission
}

export interface InpatientAlerts {
  warning: number
  exceeded: number
  pending: number
}

/** Avisos de días para el Panel de turnos. null: el rol no ve internación. */
export async function inpatientAlerts(institutionId: string): Promise<InpatientAlerts | null> {
  const { data, error } = await supabase.rpc('inpatient_alerts', { p_institution_id: institutionId })
  if (error !== null) throw toError(error, 'No pudimos cargar los avisos de internación.')
  return data as InpatientAlerts | null
}
