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
  'id, patient_id, professional_id, appointment_id, session_date, body, origin, signed_at, signed_professional_name, signed_discipline_name, signed_license_kind, signed_license_province, signed_license_number, content_hash, created_at, created_by'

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
