/**
 * Asistencia del paciente (flujo 06, ADR 0013). Funciones puras: reciben los turnos pasados
 * y devuelven contadores, etiquetas y si un ausente todavía se puede corregir.
 */

/** Lo mínimo de un turno que usan estas reglas. */
export interface HistoryAppointment {
  status: string
  starts_at: string
  cancelled_by_institution: boolean | null
  no_show_by_system: boolean
  no_show_corrected_at: string | null
}

/** Meses hacia atrás que muestra el bloque Asistencia de la ficha. */
export const attendanceMonths = 6

/** Cómo terminó el turno, para la asistencia. Reprogramados y pendientes no cuentan. */
export type AttendanceKind = 'attended' | 'no_show' | 'cancelled_patient' | 'cancelled_institution'

export function attendanceKind(a: Pick<HistoryAppointment, 'status' | 'cancelled_by_institution'>): AttendanceKind | null {
  if (a.status === 'attended') return 'attended'
  if (a.status === 'no_show') return 'no_show'
  if (a.status === 'cancelled') return a.cancelled_by_institution === true ? 'cancelled_institution' : 'cancelled_patient'
  return null
}

export const attendanceKindLabels: Record<AttendanceKind, string> = {
  attended: 'Atendidos',
  no_show: 'Ausentes',
  cancelled_patient: 'Canceló el paciente',
  cancelled_institution: 'Canceló la institución',
}

export interface AttendanceSummary {
  attended: number
  no_show: number
  cancelled_patient: number
  cancelled_institution: number
  /** Porcentaje de asistencia: atendidos sobre atendidos más ausentes. Las cancelaciones con aviso no cuentan. Null si no hay ninguno. */
  rate: number | null
}

export function attendanceSummary(list: readonly Pick<HistoryAppointment, 'status' | 'cancelled_by_institution'>[]): AttendanceSummary {
  const summary: AttendanceSummary = { attended: 0, no_show: 0, cancelled_patient: 0, cancelled_institution: 0, rate: null }
  for (const a of list) {
    const kind = attendanceKind(a)
    if (kind !== null) summary[kind] += 1
  }
  const counted = summary.attended + summary.no_show
  summary.rate = counted === 0 ? null : Math.round((summary.attended / counted) * 100)
  return summary
}

/** El estado como se muestra en la ficha: dice si el ausente lo marcó el sistema o si se corrigió. */
export function attendanceStatusLabel(a: HistoryAppointment): string {
  if (a.status === 'attended') return a.no_show_corrected_at !== null ? 'Atendido · corregido' : 'Atendido'
  if (a.status === 'no_show') return a.no_show_by_system ? 'Ausente · marcado por el sistema' : 'Ausente'
  if (a.status === 'cancelled') return a.cancelled_by_institution === true ? 'Canceló la institución' : 'Canceló el paciente'
  return ''
}

/** Días entre dos fechas AAAA-MM-DD (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000)
}

/** ¿Este ausente todavía se puede corregir? La base lo vuelve a controlar. */
export function canCorrectNoShow(status: string, appointmentDate: string, today: string, correctionDays: number): boolean {
  return status === 'no_show' && daysBetween(appointmentDate, today) <= correctionDays
}

/** Primer día (AAAA-MM-DD) de la ventana de asistencia: hoy menos `months` meses. */
export function windowStart(today: string, months = attendanceMonths): string {
  const d = new Date(`${today}T12:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() - months)
  return d.toISOString().slice(0, 10)
}
