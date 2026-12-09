/**
 * Reglas de las evoluciones (flujo 08, ADR 0014). Funciones puras; la base controla los permisos.
 */
import { z } from 'zod'

/** Roles que pueden leer evoluciones. Coincide con private.can_read_clinical_notes (el profesional, solo las de sus equipos). */
export const clinicalReaderRoles = ['director', 'coordinator', 'professional']

/** Días hacia atrás que mira el aviso "Faltan evoluciones" de Mi día. */
export const pendingNotesDays = 7

export const noteSchema = z.object({
  body: z.string().trim().min(1, { message: 'Escribí la evolución antes de guardar.' }),
})
export type NoteValues = z.input<typeof noteSchema>

/** Lo mínimo de una evolución que usan estas reglas. */
export interface NoteLike {
  id: string
  appointment_id: string | null
  signed_at: string | null
  created_by: string | null
}

export type PendingState = 'missing' | 'draft'

/**
 * Turnos atendidos sin evolución firmada: "missing" si no tiene nada, "draft" si quedó un borrador propio.
 * `notes` son las evoluciones que la persona ve de esos turnos.
 */
export function pendingNotes<T extends { id: string }>(attended: readonly T[], notes: readonly NoteLike[]): { appointment: T; state: PendingState; noteId: string | null }[] {
  const result: { appointment: T; state: PendingState; noteId: string | null }[] = []
  for (const appointment of attended) {
    const own = notes.filter((n) => n.appointment_id === appointment.id)
    if (own.some((n) => n.signed_at !== null)) continue
    const draft = own.find((n) => n.signed_at === null)
    result.push({ appointment, state: draft !== undefined ? 'draft' : 'missing', noteId: draft?.id ?? null })
  }
  return result
}

/** Firmadas primero por fecha de sesión (la más nueva arriba); los borradores propios, arriba de todo. */
export function sortNotes<T extends { signed_at: string | null; session_date: string; created_at: string }>(notes: readonly T[]): T[] {
  return [...notes].sort((a, b) => {
    const draftA = a.signed_at === null ? 0 : 1
    const draftB = b.signed_at === null ? 0 : 1
    if (draftA !== draftB) return draftA - draftB
    if (a.session_date !== b.session_date) return b.session_date.localeCompare(a.session_date)
    return b.created_at.localeCompare(a.created_at)
  })
}

export const addendumSchema = z.object({
  body: z.string().trim().min(1, { message: 'Escribí la adenda antes de guardar.' }),
})

/** Lo mínimo de una adenda que usan estas reglas. */
export interface AddendumLike {
  clinical_note_id: string
  signed_at: string | null
  created_at: string
}

/**
 * Adendas de cada evolución (ADR 0015): las firmadas, en el orden en que se escribieron, y el borrador propio aparte.
 * Una evolución tiene a lo sumo un borrador de adenda a la vez.
 */
export function addendaByNote<T extends AddendumLike>(addenda: readonly T[]): Map<string, { signed: T[]; draft: T | null }> {
  const result = new Map<string, { signed: T[]; draft: T | null }>()
  const sorted = [...addenda].sort((a, b) => (a.signed_at ?? a.created_at).localeCompare(b.signed_at ?? b.created_at))
  for (const addendum of sorted) {
    const entry = result.get(addendum.clinical_note_id) ?? { signed: [], draft: null }
    if (addendum.signed_at === null) entry.draft = addendum
    else entry.signed.push(addendum)
    result.set(addendum.clinical_note_id, entry)
  }
  return result
}

/** Las primeras 12 letras de la huella, para mostrarla sin ocupar una línea entera. */
export function shortHash(hash: string | null): string {
  return hash === null ? '' : hash.slice(0, 12)
}
