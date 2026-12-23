/**
 * Reglas de prestaciones y tarifario (ADR 0020). Funciones puras; la base controla permisos y vigencias.
 */

/** Unidades de una prestación. Coincide con el check de la base. */
export const serviceUnits = ['session', 'module', 'inpatient_day', 'other'] as const
export type ServiceUnit = (typeof serviceUnits)[number]

export const serviceUnitLabels: Record<ServiceUnit, string> = {
  session: 'Por sesión',
  module: 'Por módulo',
  inpatient_day: 'Por día de internación',
  other: 'Otra',
}

export function serviceUnitLabel(unit: string): string {
  return (serviceUnits as readonly string[]).includes(unit) ? serviceUnitLabels[unit as ServiceUnit] : unit
}

/** Roles que mantienen prestaciones y precios. Coincide con private.can_manage_prices. */
export const priceManagerRoles = ['director', 'administration']

const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 })

/** "$ 15.000,00". */
export function formatMoney(amount: number | string): string {
  return money.format(Number(amount))
}

/**
 * Lee un precio escrito como en Argentina ("15.000,50", "15000", "15000.5") y devuelve el número,
 * o null si no es un precio válido (mayor que cero, hasta dos decimales).
 */
export function parseMoney(text: string): number | null {
  const clean = text.trim().replace(/^\$\s*/, '').replace(/\s/g, '')
  if (clean === '') return null
  let normalized: string
  if (clean.includes(',')) normalized = clean.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(clean)) normalized = clean.replace(/\./g, '')
  else normalized = clean
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null
  const value = Number(normalized)
  return value > 0 ? value : null
}

/** Lo mínimo de un precio que usan estas reglas. */
export interface PriceLike {
  amount: number | string
  valid_from: string
  valid_to: string | null
}

/** El precio que rige en una fecha (AAAA-MM-DD), o null. */
export function priceOn<T extends PriceLike>(prices: readonly T[], date: string): T | null {
  return prices.find((p) => p.valid_from <= date && (p.valid_to === null || p.valid_to >= date)) ?? null
}

/** El próximo precio ya cargado que todavía no rige, o null. */
export function nextPrice<T extends PriceLike>(prices: readonly T[], date: string): T | null {
  return [...prices].filter((p) => p.valid_from > date).sort((a, b) => a.valid_from.localeCompare(b.valid_from))[0] ?? null
}

/** Historial de precios, el más nuevo arriba. */
export function priceHistory<T extends PriceLike>(prices: readonly T[]): T[] {
  return [...prices].sort((a, b) => b.valid_from.localeCompare(a.valid_from))
}
