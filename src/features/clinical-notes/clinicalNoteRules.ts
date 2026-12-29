/**
 * Reglas de las evoluciones (flujo 08, ADR 0014). Funciones puras; la base controla los permisos.
 */
import { z } from 'zod'

/** Roles que pueden leer evoluciones. Coincide con private.can_read_clinical_notes (el profesional, solo las de sus equipos). */
// Enfermería lee la HC de los internados (ADR 0025); la base vuelve a controlar a quién.
export const clinicalReaderRoles = ['director', 'coordinator', 'professional', 'nursing']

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

// ---------------------------------------------------------------------------
// Historia clínica cronológica (flujo 10, ADR 0016)
// ---------------------------------------------------------------------------

/** Lo mínimo de una evolución firmada que usa la línea de tiempo. */
export interface TimelineNoteLike {
  session_date: string
  signed_at: string | null
  signed_discipline_name: string | null
}

/** Lo mínimo de un cambio de estado del paciente. `date` es el día en Mendoza. */
export interface TimelineStatusLike {
  changed_at: string
  date: string
}

/** Lo mínimo de un documento de la HC que usa la línea de tiempo (flujos 10 y 24). */
export interface TimelineDocumentLike {
  document_date: string
  created_at: string
}

/** Valor del filtro que muestra solo los documentos de la HC. */
export const documentsFilter = '__documentos__'

export type TimelineItem<N, S, D = never> = { kind: 'note'; note: N } | { kind: 'status'; change: S } | { kind: 'document'; document: D }

export interface TimelineDay<N, S, D = never> {
  date: string
  items: TimelineItem<N, S, D>[]
}

/**
 * Evoluciones firmadas, cambios de estado y documentos de la HC en una sola línea de tiempo, por día (el más nuevo arriba).
 * La evolución va en el día de la sesión, no en el de la firma; el documento, en la fecha que figura en el papel.
 * Dentro de un día, lo más nuevo arriba. Con una disciplina elegida, solo sus evoluciones; con `documentsFilter`, solo los documentos.
 * El filtro es de presentación, no cambia qué se puede ver. Los borradores no forman parte de la historia clínica: no entran.
 */
export function buildTimeline<N extends TimelineNoteLike, S extends TimelineStatusLike, D extends TimelineDocumentLike = never>(
  notes: readonly N[],
  changes: readonly S[],
  discipline: string | null = null,
  documents: readonly D[] = [],
): TimelineDay<N, S, D>[] {
  const entries: { date: string; at: string; item: TimelineItem<N, S, D> }[] = []
  const onlyDocuments = discipline === documentsFilter
  if (!onlyDocuments) {
    for (const note of notes) {
      if (note.signed_at === null) continue
      if (discipline !== null && note.signed_discipline_name !== discipline) continue
      entries.push({ date: note.session_date, at: note.signed_at, item: { kind: 'note', note } })
    }
  }
  if (discipline === null) {
    for (const change of changes) entries.push({ date: change.date, at: change.changed_at, item: { kind: 'status', change } })
  }
  if (discipline === null || onlyDocuments) {
    for (const document of documents) entries.push({ date: document.document_date, at: document.created_at, item: { kind: 'document', document } })
  }
  entries.sort((a, b) => (a.date !== b.date ? b.date.localeCompare(a.date) : b.at.localeCompare(a.at)))

  const days: TimelineDay<N, S, D>[] = []
  for (const entry of entries) {
    const last = days[days.length - 1]
    if (last !== undefined && last.date === entry.date) last.items.push(entry.item)
    else days.push({ date: entry.date, items: [entry.item] })
  }
  return days
}

/** Los primeros `max` registros de la línea de tiempo, agrupados por día como antes. */
export function firstOfTimeline<N, S, D>(days: readonly TimelineDay<N, S, D>[], max: number): TimelineDay<N, S, D>[] {
  const result: TimelineDay<N, S, D>[] = []
  let count = 0
  for (const day of days) {
    if (count >= max) break
    const items = day.items.slice(0, max - count)
    result.push({ date: day.date, items })
    count += items.length
  }
  return result
}

/** Cuántos registros tiene la línea de tiempo. */
export function timelineSize(days: readonly TimelineDay<unknown, unknown, unknown>[]): number {
  return days.reduce((sum, day) => sum + day.items.length, 0)
}

/** Disciplinas de las evoluciones firmadas, para filtrar. En orden alfabético. */
export function timelineDisciplines(notes: readonly TimelineNoteLike[]): string[] {
  const names = new Set<string>()
  for (const note of notes) if (note.signed_at !== null && note.signed_discipline_name !== null) names.add(note.signed_discipline_name)
  return [...names].sort((a, b) => a.localeCompare(b, 'es'))
}

/** Título de una evolución firmada en la HC. Las de Enfermería son controles (ADR 0028). */
export function noteKindLabel(note: { group_session_id: string | null; appointment_id: string | null; professional?: { discipline?: { code: string | null } | null } | null }): string {
  if (note.group_session_id !== null) return 'Encuentro grupal'
  if (note.professional?.discipline?.code === 'nursing') return 'Control de enfermería'
  return note.appointment_id === null ? 'Registro sin turno' : 'Sesión'
}
