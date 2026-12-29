import { describe, expect, it } from 'vitest'
import { billingCsv, csvFileName, formatQuantity, grandTotal, groupByPayer, problems, type BillingLine } from './billingRules'

const line = (over: Partial<BillingLine>): BillingLine => ({
  patientId: 'p1',
  patientName: 'Ana Prueba',
  documentNumber: '30111222',
  memberNumber: 'A-1',
  payerId: 'osep',
  payerName: 'OSEP',
  serviceCode: '420101',
  serviceName: 'Consulta',
  source: 'rule',
  quantity: 2,
  unitPrice: 15000,
  amount: 30000,
  problem: null,
  authorizationStatus: 'submitted',
  ...over,
})

describe('prefacturación', () => {
  const lines = [
    line({}),
    line({ patientId: 'p2', patientName: 'Bruno Prueba', quantity: 1, amount: 15000.5 }),
    line({ patientId: 'p3', patientName: 'Carla Prueba', payerId: 'pami', payerName: 'PAMI', amount: 8000 }),
    line({ patientId: 'p4', patientName: 'Dante Prueba', problem: 'undefined', serviceName: null, amount: 0 }),
  ]

  it('agrupa por obra social y suma, sin las líneas con problema', () => {
    const groups = groupByPayer(lines)
    expect(groups.map((g) => [g.payerName, g.lines.length, g.total])).toEqual([
      ['OSEP', 2, 45000.5],
      ['PAMI', 1, 8000],
    ])
    expect(grandTotal(groups)).toBe(53000.5)
    expect(problems(lines).map((l) => l.patientName)).toEqual(['Dante Prueba'])
  })

  it('arma el archivo para Excel con punto y coma, coma decimal y BOM', () => {
    const csv = billingCsv([line({ patientName: 'Pérez; Ana' }), lines[3] as BillingLine], 'Noviembre 2026')
    const rows = csv.replace('\uFEFF', '').trim().split('\r\n')
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toBe('Noviembre 2026;OSEP;"Pérez; Ana";30111222;A-1;420101;Consulta;2;15000,00;30000,00')
  })

  it('nombra el archivo por mes y obra social', () => {
    expect(csvFileName('2026-11-01', 'Obra Social de Empleados Públicos')).toBe('prefacturacion-2026-11-obra-social-de-empleados-publicos.csv')
    expect(csvFileName('2026-11-01', null)).toBe('prefacturacion-2026-11-todas.csv')
  })

  it('muestra las cantidades estimadas con un decimal', () => {
    expect(formatQuantity(8)).toBe('8')
    expect(formatQuantity(8.8)).toBe('8,8')
  })
})
