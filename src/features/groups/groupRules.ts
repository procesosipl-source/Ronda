/**
 * Reglas de las actividades grupales (flujo 09, ADR 0018). Funciones puras; la base controla los permisos.
 */
import { weekdayNames } from '../professionals/professionalRules'

export type Mark = 'present' | 'absent'

/** "Martes 18:00", "Martes", o "Sin día fijo". */
export function scheduleLabel(weekday: number | null, startTime: string | null): string {
  if (weekday === null) return startTime === null ? 'Sin día fijo' : startTime.slice(0, 5)
  const day = weekdayNames[weekday] ?? ''
  return startTime === null ? day : `${day} ${startTime.slice(0, 5)}`
}

/** Inscriptos vigentes en una fecha (AAAA-MM-DD): los que estaban inscriptos ese día. */
export function enrolledOn<T extends { valid_from: string; valid_to: string | null }>(enrollments: readonly T[], date: string): T[] {
  return enrollments.filter((e) => e.valid_from <= date && (e.valid_to === null || e.valid_to >= date))
}

/** "Todos presentes": marca presentes a todos, y después se corrigen las excepciones. */
export function markAll(patientIds: readonly string[], mark: Mark): Record<string, Mark> {
  return Object.fromEntries(patientIds.map((id) => [id, mark]))
}

/** Las listas que pide la base a partir de las marcas. */
export function splitMarks(marks: Readonly<Record<string, Mark>>): { present: string[]; absent: string[] } {
  const present: string[] = []
  const absent: string[] = []
  for (const [id, mark] of Object.entries(marks)) (mark === 'present' ? present : absent).push(id)
  return { present, absent }
}

/** Mensaje si el encuentro no se puede firmar todavía, o null. */
export function signProblem(topic: string, roster: readonly string[], marks: Readonly<Record<string, Mark>>): string | null {
  if (topic.trim() === '') return 'Cargá el tema trabajado antes de firmar.'
  const missing = roster.filter((id) => marks[id] === undefined).length
  if (missing > 0) return missing === 1 ? 'Falta marcar la asistencia de 1 inscripto.' : `Falta marcar la asistencia de ${missing} inscriptos.`
  return null
}

/** "8 presentes de 10". */
export function attendanceSummary(attendance: readonly { present: boolean }[]): string {
  const present = attendance.filter((a) => a.present).length
  return `${present} ${present === 1 ? 'presente' : 'presentes'} de ${attendance.length}`
}

/** Las actividades de un día de la semana (1 = lunes … 7 = domingo), vigentes. */
export function activitiesOnWeekday<T extends { weekday: number | null; deleted_at: string | null }>(activities: readonly T[], weekday: number): T[] {
  return activities.filter((a) => a.deleted_at === null && a.weekday === weekday)
}
