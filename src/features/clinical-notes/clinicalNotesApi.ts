import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from '../../lib/supabase'
import { mendozaInstant } from '../schedule/agendaRules'

export class ClinicalNoteError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

function toError(error: { code?: string; message: string }, fallback: string): ClinicalNoteError {
  if (error.code === 'P0001') return new ClinicalNoteError(error.message)
  if (error.code === '23505') return new ClinicalNoteError('Ese turno ya tiene tu evolución. Seguí con esa.')
  return new ClinicalNoteError(`${fallback} ${connectionError}`)
}

const noteColumns =
  'id, patient_id, professional_id, appointment_id, session_date, body, origin, signed_at, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province, signed_license_number, content_hash, signed_by, created_at, created_by, group_session_id, professional:professional(discipline:discipline(code))'

/** Evoluciones del paciente que la persona puede ver: las firmadas (si lee la HC) y sus borradores. */
export async function listPatientNotes(institutionId: string, patientId: string) {
  const { data, error } = await supabase
    .from('clinical_note')
    .select(noteColumns)
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .is('deleted_at', null)
    .order('session_date', { ascending: false })
    .limit(200)
  if (error !== null) throw new ClinicalNoteError(`No pudimos cargar las evoluciones. ${connectionError}`)
  return data
}
export type ClinicalNote = Awaited<ReturnType<typeof listPatientNotes>>[number]

/** Un borrador propio, para seguir escribiéndolo. */
export async function getNote(institutionId: string, noteId: string) {
  const { data, error } = await supabase.from('clinical_note').select(noteColumns).eq('institution_id', institutionId).eq('id', noteId).maybeSingle()
  if (error !== null) throw new ClinicalNoteError(`No pudimos cargar la evolución. ${connectionError}`)
  return data
}

/** Guarda el borrador (nuevo o existente). Devuelve su id. */
export async function saveDraft(institutionId: string, v: { patientId: string; body: string; noteId?: string | null; appointmentId?: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('save_clinical_note_draft', {
    p_institution_id: institutionId,
    p_patient_id: v.patientId,
    p_body: v.body,
    p_note_id: v.noteId ?? undefined,
    p_appointment_id: v.appointmentId ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la evolución.')
  if (data === null) throw new ClinicalNoteError('Solo escribe evoluciones un profesional del equipo tratante, y solo las propias.')
  return data
}

/** Firma un borrador: guarda el texto final y cierra la evolución, en un solo paso del servidor. */
export async function signNote(institutionId: string, v: { noteId: string; body: string }) {
  const { data, error } = await supabase.rpc('sign_clinical_note', { p_institution_id: institutionId, p_note_id: v.noteId, p_body: v.body })
  if (error !== null) throw toError(error, 'No pudimos firmar la evolución.')
  if (!data) throw new ClinicalNoteError('Solo firma su autor, mientras integre el equipo tratante.')
}

/** Descarta un borrador propio (queda marcado, no se borra). */
export async function discardDraft(institutionId: string, noteId: string) {
  const { data, error } = await supabase.rpc('discard_clinical_note_draft', { p_institution_id: institutionId, p_note_id: noteId })
  if (error !== null) throw toError(error, 'No pudimos descartar el borrador.')
  if (!data) throw new ClinicalNoteError('Solo su autor descarta un borrador.')
}

// ---------------------------------------------------------------------------
// Adendas (ADR 0015): solo del autor de la evolución, con borrador y firma.
// ---------------------------------------------------------------------------

const addendumColumns =
  'id, clinical_note_id, body, signed_at, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province, signed_license_number, content_hash, created_at, created_by'

/** Adendas del paciente que la persona puede ver: las firmadas de las evoluciones que ve, y sus borradores. */
export async function listPatientAddenda(institutionId: string, patientId: string) {
  const { data, error } = await supabase
    .from('clinical_note_addendum')
    .select(addendumColumns)
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true })
  if (error !== null) throw new ClinicalNoteError(`No pudimos cargar las adendas. ${connectionError}`)
  return data
}
export type ClinicalNoteAddendum = Awaited<ReturnType<typeof listPatientAddenda>>[number]

/** Guarda el borrador de una adenda (nuevo o existente). Devuelve su id. */
export async function saveAddendumDraft(institutionId: string, v: { noteId: string; body: string; addendumId?: string | null }): Promise<string> {
  const { data, error } = await supabase.rpc('save_clinical_note_addendum_draft', {
    p_institution_id: institutionId,
    p_note_id: v.noteId,
    p_body: v.body,
    p_addendum_id: v.addendumId ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la adenda.')
  if (data === null) throw new ClinicalNoteError('Solo agrega adendas quien firmó la evolución.')
  return data
}

/** Firma una adenda: texto final y firma en un solo paso del servidor. */
export async function signAddendum(institutionId: string, v: { addendumId: string; body: string }) {
  const { data, error } = await supabase.rpc('sign_clinical_note_addendum', { p_institution_id: institutionId, p_addendum_id: v.addendumId, p_body: v.body })
  if (error !== null) throw toError(error, 'No pudimos firmar la adenda.')
  if (!data) throw new ClinicalNoteError('Solo firma la adenda quien la escribió.')
}

/** Descarta un borrador de adenda propio (queda marcado, no se borra). */
export async function discardAddendumDraft(institutionId: string, addendumId: string) {
  const { data, error } = await supabase.rpc('discard_clinical_note_addendum_draft', { p_institution_id: institutionId, p_addendum_id: addendumId })
  if (error !== null) throw toError(error, 'No pudimos descartar el borrador.')
  if (!data) throw new ClinicalNoteError('Solo su autor descarta un borrador.')
}

// ---------------------------------------------------------------------------
// Quién ve la HC (ADR 0015)
// ---------------------------------------------------------------------------

export type RecordAccess = { access: 'full' } | { access: 'own_notes'; displayName: string } | { access: 'denied' }

/**
 * Qué puede ver quien abre la ficha de un paciente. Si no puede verla, el servidor lo registra como acceso denegado.
 * Quien dejó el equipo tratante ve solo las evoluciones que firmó.
 */
export async function openPatientRecord(institutionId: string, patientId: string): Promise<RecordAccess> {
  const { data, error } = await supabase.rpc('open_patient_record', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw new ClinicalNoteError(`No pudimos abrir la ficha. ${connectionError}`)
  const row = data[0]
  if (row?.access === 'full') return { access: 'full' }
  if (row?.access === 'own_notes') return { access: 'own_notes', displayName: row.display_name }
  return { access: 'denied' }
}

/**
 * Registra en la auditoría que la persona abrió la historia clínica del paciente (ADR 0016).
 * Devuelve false si no puede verla: la base lo registra como acceso denegado.
 * Si la volvió a abrir hace poco, la base no lo repite.
 */
export async function recordRecordView(institutionId: string, patientId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('record_clinical_record_view', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) throw new ClinicalNoteError(`No pudimos abrir la historia clínica. ${connectionError}`)
  return data
}

/** Pacientes que la persona atendió y ya no integra su equipo: los de las evoluciones que firmó. */
export async function listFormerPatients(institutionId: string) {
  const { data, error } = await supabase.rpc('my_former_patients', { p_institution_id: institutionId })
  if (error !== null) throw new ClinicalNoteError(`No pudimos cargar los pacientes que atendiste antes. ${connectionError}`)
  return data
}

/**
 * Turnos atendidos o en consulta del profesional desde `from` (AAAA-MM-DD),
 * con las evoluciones que la persona ve de esos turnos (sus borradores, con el texto, y las firmadas).
 */
export async function listMyAttended(institutionId: string, professionalId: string, from: string) {
  const { data, error } = await supabase
    .from('appointment')
    .select('id, starts_at, ends_at, status, professional_id, patient:patient(id, first_name, last_name, chosen_name), session_type:session_type(name)')
    .eq('institution_id', institutionId)
    .eq('professional_id', professionalId)
    .in('status', ['attended', 'in_progress'])
    .gte('starts_at', mendozaInstant(from, '00:00'))
    .order('starts_at', { ascending: false })
  if (error !== null) throw new ClinicalNoteError(`No pudimos cargar tus turnos atendidos. ${connectionError}`)
  const ids = data.map((a) => a.id)
  if (ids.length === 0) return { attended: data, notes: [] }
  const notes = await supabase
    .from('clinical_note')
    .select('id, appointment_id, signed_at, created_by, body')
    .eq('institution_id', institutionId)
    .eq('professional_id', professionalId)
    .in('appointment_id', ids)
    .is('deleted_at', null)
  if (notes.error !== null) throw new ClinicalNoteError(`No pudimos cargar tus evoluciones. ${connectionError}`)
  return { attended: data, notes: notes.data }
}
export type AttendedAppointment = Awaited<ReturnType<typeof listMyAttended>>['attended'][number]

// ---------------------------------------------------------------------------
// Exportar la HC a PDF (flujo 10, ADR 0019)
// ---------------------------------------------------------------------------

/**
 * Pide al servidor el PDF de la historia clínica. El servidor controla el permiso, lo deja en la auditoría
 * antes de generarlo y devuelve un enlace que vence en dos minutos. Cada exportación es un PDF nuevo.
 */
export async function exportRecord(institutionId: string, patientId: string): Promise<string> {
  const { data, error } = await supabase.functions.invoke<{ url: string }>('export-clinical-record', { body: { institutionId, patientId } })
  if (error !== null) {
    if (error instanceof FunctionsHttpError) {
      const body: unknown = await (error.context as Response).json().catch(() => null)
      if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') throw new ClinicalNoteError(body.error)
    }
    throw new ClinicalNoteError(`No pudimos armar el PDF. ${connectionError}`)
  }
  if (data === null) throw new ClinicalNoteError(`No pudimos armar el PDF. ${connectionError}`)
  return data.url
}
