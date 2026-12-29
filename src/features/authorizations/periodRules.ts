/** Mes que se mira en Autorizaciones y Prefacturación: de 5 meses atrás a 3 adelante (flujos 18 y 19). */

const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

export const monthsBack = 5
export const monthsAhead = 3

/** "2026-12-15" → "2026-12-01". */
export function monthOf(isoDate: string): string {
  return `${isoDate.slice(0, 7)}-01`
}

/** Suma meses a un "AAAA-MM-01". */
export function shiftMonth(period: string, months: number): string {
  const year = Number(period.slice(0, 4))
  const month = Number(period.slice(5, 7)) - 1 + months
  const y = year + Math.floor(month / 12)
  const m = ((month % 12) + 12) % 12
  return `${y}-${String(m + 1).padStart(2, '0')}-01`
}

/** "2026-12-01" → "Diciembre 2026". */
export function monthLabel(period: string): string {
  return `${monthNames[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`
}

/** Cuántos meses hay de `from` a `to` (positivo si `to` es posterior). */
export function monthDiff(from: string, to: string): number {
  return (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7))
}

export type PeriodKind = 'past' | 'current' | 'future'

export function periodKind(period: string, today: string): PeriodKind {
  const diff = monthDiff(monthOf(today), period)
  return diff < 0 ? 'past' : diff === 0 ? 'current' : 'future'
}

export function canGoBack(period: string, today: string): boolean {
  return monthDiff(monthOf(today), period) > -monthsBack
}

export function canGoForward(period: string, today: string): boolean {
  return monthDiff(monthOf(today), period) < monthsAhead
}
