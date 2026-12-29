// Reglas puras de los controles de enfermería (flujo 16, ADR 0028). La base vuelve a controlar todo.

export interface NursingControl {
  id: string
  patientId: string
  clinicalNoteId: string
  takenAt: string
  systolic: number | null
  diastolic: number | null
  temperature: number | null
  heartRate: number | null
  spo2: number | null
  outOfRange: VitalSign[]
  recordedBy: string | null
  note: string | null
  addenda: number
}

export type VitalSign = 'systolic' | 'diastolic' | 'temperature' | 'heart_rate' | 'spo2'

export const vitalLabels: Record<VitalSign, string> = {
  systolic: 'TA máxima',
  diastolic: 'TA mínima',
  temperature: 'Temperatura',
  heart_rate: 'Frecuencia cardíaca',
  spo2: 'Saturación',
}

export const vitalUnits: Record<VitalSign, string> = {
  systolic: 'mmHg',
  diastolic: 'mmHg',
  temperature: '°C',
  heart_rate: 'lpm',
  spo2: '%',
}

/** "120/80" → { systolic: 120, diastolic: 80 }. Vacío → null. */
export function parseBloodPressure(text: string): { systolic: number; diastolic: number } | null | { error: string } {
  const t = text.trim()
  if (t === '') return null
  const m = /^(\d{2,3})\s*[/-]\s*(\d{2,3})$/.exec(t)
  if (m === null) return { error: 'Escribila como 120/80.' }
  const systolic = Number(m[1])
  const diastolic = Number(m[2])
  if (systolic <= diastolic) return { error: 'La máxima tiene que ser mayor que la mínima.' }
  return { systolic, diastolic }
}

/** Número con coma o punto ("36,5"), dentro de un rango posible. Vacío → null. */
export function parseVital(text: string, min: number, max: number, integer = true): number | null | { error: string } {
  const t = text.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n))) return { error: integer ? 'Escribí un número entero.' : 'Escribí un número, por ejemplo 36,5.' }
  if (n < min || n > max) return { error: `Tiene que estar entre ${min} y ${max}.` }
  return n
}

export function isError(v: unknown): v is { error: string } {
  return typeof v === 'object' && v !== null && 'error' in v
}

/** "TA 120/80 · 36,5 °C · FC 78 · Sat 97 %" */
export function vitalsSummary(c: Pick<NursingControl, 'systolic' | 'diastolic' | 'temperature' | 'heartRate' | 'spo2'>): string {
  const parts: string[] = []
  if (c.systolic !== null && c.diastolic !== null) parts.push(`TA ${c.systolic}/${c.diastolic}`)
  if (c.temperature !== null) parts.push(`${String(c.temperature).replace('.', ',')} °C`)
  if (c.heartRate !== null) parts.push(`FC ${c.heartRate}`)
  if (c.spo2 !== null) parts.push(`Sat ${c.spo2} %`)
  return parts.join(' · ')
}

export function outOfRangeLabel(signs: VitalSign[]): string {
  return signs.map((s) => vitalLabels[s]).join(', ')
}
