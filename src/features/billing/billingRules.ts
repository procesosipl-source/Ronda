/** Prefacturación (flujo 19, ADR 0023): agrupar por obra social, avisos y archivo para Excel. El cálculo lo hace la base. */

export type BillingState = 'closed' | 'ended' | 'current' | 'estimate'
export type BillingProblem = 'undefined' | 'no_price' | 'no_coverage'

export interface BillingLine {
  patientId: string
  patientName: string
  documentNumber: string | null
  memberNumber: string | null
  payerId: string | null
  payerName: string | null
  serviceCode: string | null
  serviceName: string | null
  source: 'rule' | 'exception' | 'undefined'
  quantity: number
  unitPrice: number | null
  amount: number
  problem: BillingProblem | null
  authorizationStatus: string | null
}

export interface BillingPreview {
  period: string
  state: BillingState
  lines: BillingLine[]
  closedAt: string | null
  closedBy: string | null
  lastReopen: { at: string; reason: string; by: string | null } | null
}

export const billingRoles = ['director', 'administration']
export const reopenRoles = ['director']

export const problemLabels: Record<BillingProblem, string> = {
  undefined: 'No definido',
  no_price: 'Sin precio',
  no_coverage: 'Sin cobertura',
}

export const problemHelp: Record<BillingProblem, string> = {
  undefined: 'Ninguna regla de cobertura coincide: agregá una regla o cargá una excepción.',
  no_price: 'La prestación no tiene precio para esa obra social en ese mes: cargalo en el tarifario.',
  no_coverage: 'El paciente no tiene obra social cargada en ese mes.',
}

export function problems(lines: BillingLine[]): BillingLine[] {
  return lines.filter((l) => l.problem !== null)
}

export interface PayerGroup {
  payerId: string | null
  payerName: string
  lines: BillingLine[]
  total: number
}

/** Una tabla por obra social, con su subtotal. Las líneas con problema van aparte (no suman). */
export function groupByPayer(lines: BillingLine[]): PayerGroup[] {
  const groups = new Map<string, PayerGroup>()
  for (const line of lines) {
    if (line.problem !== null) continue
    const key = line.payerId ?? ''
    const group = groups.get(key) ?? { payerId: line.payerId, payerName: line.payerName ?? 'Sin obra social', lines: [], total: 0 }
    group.lines.push(line)
    group.total = Math.round((group.total + line.amount) * 100) / 100
    groups.set(key, group)
  }
  return [...groups.values()].sort((a, b) => a.payerName.localeCompare(b.payerName, 'es'))
}

export function grandTotal(groups: PayerGroup[]): number {
  return Math.round(groups.reduce((sum, g) => sum + g.total, 0) * 100) / 100
}

/** Cantidad legible: las estimaciones pueden tener decimales. */
export function formatQuantity(quantity: number): string {
  return Number.isInteger(quantity) ? String(quantity) : quantity.toLocaleString('es-AR', { maximumFractionDigits: 1 })
}

function csvCell(value: string | number | null): string {
  if (value === null) return ''
  const text = typeof value === 'number' ? value.toFixed(2).replace('.', ',') : value
  return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/**
 * Archivo para Excel: separado por punto y coma, con coma decimal y BOM, como lo abre Excel en español.
 * El formato propio de cada obra social se configura más adelante (flujo 19, regla 11).
 */
export function billingCsv(lines: BillingLine[], periodLabel: string): string {
  const header = ['Período', 'Obra social', 'Paciente', 'Documento', 'Afiliado', 'Código', 'Prestación', 'Cantidad', 'Precio', 'Importe']
  const rows = lines
    .filter((l) => l.problem === null)
    .map((l) =>
      [
        periodLabel,
        l.payerName,
        l.patientName,
        l.documentNumber,
        l.memberNumber,
        l.serviceCode,
        l.serviceName,
        formatQuantity(l.quantity),
        l.unitPrice,
        l.amount,
      ]
        .map(csvCell)
        .join(';'),
    )
  return `\uFEFF${[header.join(';'), ...rows].join('\r\n')}\r\n`
}

/** Nombre del archivo: prefacturacion-2026-11-osep.csv */
export function csvFileName(period: string, payerName: string | null): string {
  const slug = (payerName ?? 'todas')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
  return `prefacturacion-${period.slice(0, 7)}-${slug}.csv`
}
