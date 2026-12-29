import { describe, expect, it } from 'vitest'
import { boardColumns, boardSummary, itemAlerts, usageLabel, type Board, type BoardItem } from './authorizationRules'
import { canGoBack, canGoForward, monthDiff, monthLabel, monthOf, periodKind, shiftMonth } from './periodRules'

const item: BoardItem = {
  id: '1',
  patientId: 'p',
  patientName: 'Ana Prueba',
  payerName: 'OSEP',
  serviceName: 'Consulta',
  status: 'authorized',
  quantity: 8,
  consumed: 3,
  expiresOn: '2027-01-31',
  payerReference: null,
  paidOn: null,
  paidAmount: null,
  expiringSoon: false,
  expired: false,
  exceeded: false,
  exhausted: false,
  awaiting: false,
}

describe('meses', () => {
  it('suma y resta meses cruzando el año', () => {
    expect(shiftMonth('2026-12-01', 1)).toBe('2027-01-01')
    expect(shiftMonth('2027-01-01', -1)).toBe('2026-12-01')
    expect(shiftMonth('2026-12-01', -5)).toBe('2026-07-01')
    expect(monthDiff('2026-12-01', '2027-03-01')).toBe(3)
  })

  it('nombra el mes y lo clasifica respecto de hoy', () => {
    expect(monthLabel('2026-12-01')).toBe('Diciembre 2026')
    expect(monthOf('2026-12-29')).toBe('2026-12-01')
    expect(periodKind('2026-11-01', '2026-12-29')).toBe('past')
    expect(periodKind('2026-12-01', '2026-12-29')).toBe('current')
    expect(periodKind('2027-01-01', '2026-12-29')).toBe('future')
  })

  it('deja ir de 5 meses atrás a 3 adelante', () => {
    expect(canGoBack('2026-08-01', '2026-12-29')).toBe(true)
    expect(canGoBack('2026-07-01', '2026-12-29')).toBe(false)
    expect(canGoForward('2027-02-01', '2026-12-29')).toBe(true)
    expect(canGoForward('2027-03-01', '2026-12-29')).toBe(false)
  })
})

describe('tablero de autorizaciones', () => {
  it('muestra el uso como N de M', () => {
    expect(usageLabel(item)).toBe('3 de 8')
    expect(usageLabel({ quantity: null, consumed: 1 })).toBe('1 atendida')
  })

  it('arma los avisos en orden de importancia', () => {
    expect(itemAlerts({ ...item, consumed: 10, exceeded: true, expiringSoon: true }).map((a) => a.text)).toEqual([
      'Excedida: 2 de más, a resolver',
      'Vence en menos de 15 días',
    ])
    expect(itemAlerts({ ...item, expired: true, expiringSoon: true }).map((a) => a.text)).toEqual(['Vencida'])
    expect(itemAlerts({ ...item, exhausted: true })[0]?.text).toBe('Agotada')
    expect(itemAlerts(item)).toEqual([])
  })

  it('A pedir no aparece en los meses terminados', () => {
    const board: Board = { period: '2026-12-01', items: [item], toRequest: [], isFuture: false, isPast: true }
    expect(boardColumns(board).map((c) => c.key)).toEqual(['requested', 'authorized', 'rejected', 'submitted', 'paid'])
    expect(boardColumns({ ...board, isPast: false })[0]).toEqual({ key: 'toRequest', label: 'A pedir', count: 0 })
    expect(boardColumns(board).find((c) => c.key === 'authorized')?.count).toBe(1)
  })

  it('resume los avisos del mes', () => {
    const board: Board = {
      period: '2026-12-01',
      items: [item, { ...item, id: '2', exceeded: true }, { ...item, id: '3', status: 'requested', awaiting: true, expired: true }],
      toRequest: [],
      isFuture: false,
      isPast: false,
    }
    expect(boardSummary(board)).toEqual({ expiring: 1, exceeded: 1, awaiting: 1 })
  })
})
