// Reglas puras de la ronda de administración (flujo 15, ADR 0027). La base vuelve a controlar todo.
import { addDays, mendozaDateTime, mendozaInstant } from '../schedule/agendaRules'

export interface Administration {
  id: string
  status: 'administered' | 'not_administered'
  reasonCode: string | null
  reasonNote: string | null
  administeredAt: string | null
  recordedAt: string
  recordedBy: string | null
  history: { administeredAt: string | null; recordedAt: string; recordedBy: string | null }[]
  correctionReason: string | null
}

export interface RoundDose {
  orderId: string
  scheduledTime: string
  scheduledAt: string
  medication: string
  dose: string
  route: string
  version: number
  instructions: string | null
  administration: Administration | null
}

export interface RoundPrn {
  orderId: string
  medication: string
  dose: string
  route: string
  indication: string
  version: number
  given: Administration[]
}

export interface RoundPatient {
  patientId: string
  admissionId: string
  patientName: string
  bed: string | null
  doses: RoundDose[]
  prn: RoundPrn[]
}

export interface Round {
  date: string
  now: string
  canRecord: boolean
  earlyMinutes: number
  lateMinutes: number
  backdateMinutes: number
  patients: RoundPatient[]
}

export const notGivenReasons = [
  { code: 'refused', label: 'Rechazo del paciente' },
  { code: 'leave', label: 'Permiso de salida' },
  { code: 'suspended_by_shift', label: 'Suspendida por la guardia' },
  { code: 'other', label: 'Otro' },
] as const

export function reasonLabel(code: string | null): string {
  return notGivenReasons.find((r) => r.code === code)?.label ?? ''
}

export type DoseState = 'administered' | 'not_administered' | 'too_early' | 'due' | 'late'

/** En qué está una toma prevista: registrada, todavía no, a horario o atrasada. */
export function doseState(dose: Pick<RoundDose, 'scheduledAt' | 'administration'>, now: Date, earlyMinutes: number, lateMinutes: number): DoseState {
  if (dose.administration !== null) return dose.administration.status
  const at = new Date(dose.scheduledAt).getTime()
  if (now.getTime() < at - earlyMinutes * 60_000) return 'too_early'
  if (now.getTime() > at + lateMinutes * 60_000) return 'late'
  return 'due'
}

/** "Desde las 07:00": desde cuándo se puede registrar. */
export function opensAt(scheduledAt: string, earlyMinutes: number): string {
  return mendozaDateTime(new Date(new Date(scheduledAt).getTime() - earlyMinutes * 60_000).toISOString()).time
}

/** Agrupa las tomas por horario previsto, en orden, con el paciente de cada una. */
export function groupBySlot(patients: RoundPatient[]): { time: string; items: { patient: RoundPatient; dose: RoundDose }[] }[] {
  const slots = new Map<string, { patient: RoundPatient; dose: RoundDose }[]>()
  for (const patient of patients) {
    for (const dose of patient.doses) {
      const list = slots.get(dose.scheduledTime) ?? []
      list.push({ patient, dose })
      slots.set(dose.scheduledTime, list)
    }
  }
  return [...slots.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([time, items]) => ({ time, items }))
}

/** El horario que conviene mostrar primero: el primero con tomas pendientes ya abiertas, o el próximo. */
export function focusSlot(slots: ReturnType<typeof groupBySlot>, now: Date, earlyMinutes: number, lateMinutes: number): string | null {
  const pendingOpen = slots.find((s) => s.items.some((i) => ['due', 'late'].includes(doseState(i.dose, now, earlyMinutes, lateMinutes))))
  if (pendingOpen !== undefined) return pendingOpen.time
  return slots.find((s) => s.items.some((i) => doseState(i.dose, now, earlyMinutes, lateMinutes) === 'too_early'))?.time ?? null
}

/**
 * Convierte una hora "HH:MM" de Mendoza en un instante, eligiendo el día más cercano a la referencia
 * (una toma de las 23:30 dada a las 00:10 es del día siguiente).
 */
export function resolveTime(hhmm: string, reference: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(hhmm)) return null
  const refDate = mendozaDateTime(reference).date
  const ref = new Date(reference).getTime()
  const candidates = [-1, 0, 1].map((d) => mendozaInstant(addDays(refDate, d), hhmm))
  return candidates.reduce((best, c) => (Math.abs(new Date(c).getTime() - ref) < Math.abs(new Date(best).getTime() - ref) ? c : best))
}

/** Mismo control que la base, para avisar antes de mandar: no futura y no muy anterior al horario previsto. */
export function administeredTimeError(instant: string, now: Date, scheduledAt: string | null, backdateMinutes: number): string | null {
  const at = new Date(instant).getTime()
  if (at > now.getTime() + 60_000) return 'La hora no puede ser futura.'
  if (scheduledAt !== null && at < new Date(scheduledAt).getTime() - backdateMinutes * 60_000) return 'La hora es demasiado anterior al horario previsto: revisala.'
  return null
}

/** "Administrada 08:05 · registrada 09:40" (la segunda solo si difieren en más de 15 minutos). */
export function administrationLabel(a: Administration): string {
  if (a.status === 'not_administered') return `No administrada · ${reasonLabel(a.reasonCode)}${a.reasonNote === null ? '' : `: ${a.reasonNote}`}`
  const given = mendozaDateTime(a.administeredAt ?? a.recordedAt).time
  const recorded = mendozaDateTime(a.recordedAt).time
  const late = new Date(a.recordedAt).getTime() - new Date(a.administeredAt ?? a.recordedAt).getTime() > 15 * 60_000
  return late ? `Administrada ${given} · registrada ${recorded}` : `Administrada ${given}`
}
