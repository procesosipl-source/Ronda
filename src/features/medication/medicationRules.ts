// Reglas puras de la medicación (flujo 14, ADR 0026). La base vuelve a controlar todo.

export interface MedicationOrder {
  id: string
  lineageId: string
  version: number
  medicationId: string
  medicationName: string
  presentation: string | null
  dose: string
  routeId: string
  routeCode: string
  routeName: string
  isPrn: boolean
  prnIndication: string | null
  instructions: string | null
  times: string[]
  prescriberName: string | null
  validFrom: string
  validTo: string | null
  endReason: 'replaced' | 'suspended' | 'discharge' | null
  endNote: string | null
  inpatient: boolean
}

export interface PatientMedication {
  canPrescribe: boolean
  orders: MedicationOrder[]
}

export const endReasonLabels: Record<string, string> = {
  replaced: 'Reemplazado por una versión nueva',
  suspended: 'Suspendido',
  discharge: 'Suspendido por el egreso',
}

/** "Sertralina 50 mg" */
export function medicationLabel(o: { medicationName: string; presentation: string | null }): string {
  return o.presentation === null ? o.medicationName : `${o.medicationName} ${o.presentation}`
}

/** "08:00 · 20:00", o "A demanda: ante insomnio". */
export function scheduleLabel(o: Pick<MedicationOrder, 'isPrn' | 'prnIndication' | 'times'>): string {
  if (o.isPrn) return `A demanda${o.prnIndication === null ? '' : `: ${o.prnIndication}`}`
  return o.times.join(' · ')
}

export function splitOrders(orders: MedicationOrder[]): { current: MedicationOrder[]; past: MedicationOrder[] } {
  return { current: orders.filter((o) => o.validTo === null), past: orders.filter((o) => o.validTo !== null) }
}

/**
 * Lee los horarios escritos a mano: "8, 14:30 20" → ["08:00", "14:30", "20:00"], ordenados.
 * Devuelve un mensaje si alguno no es una hora válida o está repetido.
 */
export function parseTimes(text: string): { times: string[] } | { error: string } {
  const parts = text.split(/[\s,;]+/).filter((p) => p !== '')
  const times: string[] = []
  for (const part of parts) {
    const m = /^(\d{1,2})(?::?(\d{2}))?$/.exec(part.replace('.', ':').replace(/h$/i, ''))
    const hour = m === null ? NaN : Number(m[1])
    const minute = m === null ? NaN : Number(m[2] ?? '0')
    if (!Number.isInteger(hour) || hour > 23 || !Number.isInteger(minute) || minute > 59) {
      return { error: `"${part}" no es un horario. Escribilo como 08:00.` }
    }
    const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
    if (times.includes(value)) return { error: `El horario ${value} está repetido.` }
    times.push(value)
  }
  return { times: times.sort() }
}
