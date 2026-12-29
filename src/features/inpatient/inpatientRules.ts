/** Internación (flujos 11, 12 y 13, ADR 0025): textos y armado de pantalla. Los días los calcula la base. */

export const bedManagerRoles = ['director', 'administration']
export const transferRoles = ['director', 'administration', 'nursing']
export const inpatientViewerRoles = ['director', 'coordinator', 'administration', 'nursing', 'professional']

export type DaysWarning = 'ok' | 'warning' | 'exceeded' | 'pending'

export interface BedAdmission {
  id: string
  patientId: string
  patientName: string
  admittedAt: string
  kind: 'voluntary' | 'involuntary'
  pendingAuthorization: boolean
  payerName: string | null
  elapsed: number
  authorized: number | null
  remaining: number | null
  warning: DaysWarning
  pendingExtension: boolean
}

export interface BedRow {
  bedId: string
  bedName: string
  roomId: string
  roomName: string
  siteName: string
  admission: BedAdmission | { hidden: true } | null
}

export function isVisibleAdmission(a: BedRow['admission']): a is BedAdmission {
  return a !== null && !('hidden' in a)
}

export const dischargeKinds = ['medical', 'referral', 'voluntary_withdrawal', 'absconded'] as const
export const dischargeKindLabels: Record<string, string> = {
  medical: 'Alta médica',
  referral: 'Derivación a otra institución',
  voluntary_withdrawal: 'Retiro voluntario',
  absconded: 'Egreso sin aviso',
}

/** Habitaciones con sus camas, en orden, para el mapa. */
export function groupByRoom(beds: BedRow[]): { roomId: string; roomName: string; siteName: string; beds: BedRow[] }[] {
  const rooms = new Map<string, { roomId: string; roomName: string; siteName: string; beds: BedRow[] }>()
  for (const bed of beds) {
    const room = rooms.get(bed.roomId) ?? { roomId: bed.roomId, roomName: bed.roomName, siteName: bed.siteName, beds: [] }
    room.beds.push(bed)
    rooms.set(bed.roomId, room)
  }
  return [...rooms.values()]
}

export function occupancySummary(beds: BedRow[]): { total: number; occupied: number; free: number } {
  const occupied = beds.filter((b) => b.admission !== null).length
  return { total: beds.length, occupied, free: beds.length - occupied }
}

/** "Día 10 de 12 · quedan 2"; sin días cargados, "Día 3 · pendiente de autorización". */
export function daysLabel(a: Pick<BedAdmission, 'elapsed' | 'authorized' | 'remaining'>): string {
  if (a.authorized === null || a.remaining === null) return `Día ${a.elapsed} · pendiente de autorización`
  if (a.remaining < 0) return `Día ${a.elapsed} de ${a.authorized} · excede ${-a.remaining}`
  if (a.remaining === 0) return `Día ${a.elapsed} de ${a.authorized} · hoy vence`
  return `Día ${a.elapsed} de ${a.authorized} · ${a.remaining === 1 ? 'queda 1' : `quedan ${a.remaining}`}`
}

/** Porcentaje usado de los días autorizados, para la barra (tope 100). */
export function daysProgress(a: Pick<BedAdmission, 'elapsed' | 'authorized'>): number {
  if (a.authorized === null || a.authorized <= 0) return 100
  return Math.min(100, Math.round((a.elapsed / a.authorized) * 100))
}

export const warningTone: Record<DaysWarning, { bar: string; text: string; label: string | null }> = {
  ok: { bar: 'bg-ok', text: 'text-ok', label: null },
  warning: { bar: 'bg-warn', text: 'text-warn', label: 'Pedir prórroga' },
  exceeded: { bar: 'bg-danger', text: 'text-danger', label: 'Excede lo autorizado' },
  pending: { bar: 'bg-ink-3', text: 'text-ink-2', label: 'Pendiente de autorización' },
}
