/** Autorizaciones (flujo 18, ADR 0022): textos y columnas del tablero. Los estados los controla la base. */

export const authorizationStatuses = ['requested', 'authorized', 'rejected', 'submitted', 'paid'] as const
export type AuthorizationStatus = (typeof authorizationStatuses)[number]

export const authorizationStatusLabels: Record<AuthorizationStatus, string> = {
  requested: 'Solicitada',
  authorized: 'Autorizada',
  rejected: 'No autorizada',
  submitted: 'Presentada',
  paid: 'Cobrada',
}

export const authorizationManagerRoles = ['director', 'administration']

export interface BoardItem {
  id: string
  patientId: string
  patientName: string
  payerName: string
  serviceName: string
  status: AuthorizationStatus
  quantity: number | null
  consumed: number
  expiresOn: string | null
  payerReference: string | null
  paidOn: string | null
  paidAmount: number | null
  expiringSoon: boolean
  expired: boolean
  exceeded: boolean
  exhausted: boolean
  awaiting: boolean
}

export interface ToRequest {
  patientId: string
  patientName: string
  payerName: string
  serviceName: string | null
  undefined: boolean
}

export interface Board {
  period: string
  items: BoardItem[]
  toRequest: ToRequest[]
  isFuture: boolean
  isPast: boolean
}

/** "Sesión 3 de 8"; sin cantidad todavía, "3 atendidas". */
export function usageLabel(item: Pick<BoardItem, 'quantity' | 'consumed'>): string {
  if (item.quantity === null) return item.consumed === 1 ? '1 atendida' : `${item.consumed} atendidas`
  return `${item.consumed} de ${item.quantity}`
}

/** Avisos de una autorización, en el orden en que importan. El color acompaña, el texto manda. */
export function itemAlerts(item: BoardItem): { tone: 'danger' | 'warn'; text: string }[] {
  const alerts: { tone: 'danger' | 'warn'; text: string }[] = []
  if (item.exceeded) alerts.push({ tone: 'danger', text: `Excedida: ${item.consumed - (item.quantity ?? 0)} de más, a resolver` })
  if (item.expired) alerts.push({ tone: 'danger', text: 'Vencida' })
  else if (item.expiringSoon) alerts.push({ tone: 'warn', text: 'Vence en menos de 15 días' })
  if (item.exhausted && !item.exceeded) alerts.push({ tone: 'warn', text: 'Agotada' })
  if (item.awaiting) alerts.push({ tone: 'warn', text: 'Sin respuesta' })
  return alerts
}

/** Columnas del tablero. A pedir solo en el mes en curso y los futuros. */
export function boardColumns(board: Board): { key: AuthorizationStatus | 'toRequest'; label: string; count: number }[] {
  const columns: { key: AuthorizationStatus | 'toRequest'; label: string; count: number }[] = []
  if (!board.isPast) columns.push({ key: 'toRequest', label: 'A pedir', count: board.toRequest.length })
  for (const status of authorizationStatuses) {
    columns.push({ key: status, label: authorizationStatusLabels[status], count: board.items.filter((i) => i.status === status).length })
  }
  return columns
}

export function boardSummary(board: Board): { expiring: number; exceeded: number; awaiting: number } {
  return {
    expiring: board.items.filter((i) => i.expiringSoon || i.expired).length,
    exceeded: board.items.filter((i) => i.exceeded).length,
    awaiting: board.items.filter((i) => i.awaiting).length,
  }
}
