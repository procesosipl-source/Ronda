import { describe, expect, it } from 'vitest'
import { formatMoney, nextPrice, parseMoney, priceHistory, priceOn, serviceUnitLabel } from './serviceRules'

const prices = [
  { id: 'viejo', amount: '15000.00', valid_from: '2027-01-01', valid_to: '2027-02-28' },
  { id: 'actual', amount: '18000.00', valid_from: '2027-03-01', valid_to: null },
]

describe('priceOn', () => {
  it('da el precio que rige en cada fecha', () => {
    expect(priceOn(prices, '2027-02-15')?.id).toBe('viejo')
    expect(priceOn(prices, '2027-03-01')?.id).toBe('actual')
    expect(priceOn(prices, '2026-12-31')).toBeNull()
  })
})

describe('nextPrice', () => {
  it('da el próximo precio cargado que todavía no rige', () => {
    expect(nextPrice(prices, '2027-02-15')?.id).toBe('actual')
    expect(nextPrice(prices, '2027-03-15')).toBeNull()
  })
})

describe('priceHistory', () => {
  it('ordena del más nuevo al más viejo', () => {
    expect(priceHistory(prices).map((p) => p.id)).toEqual(['actual', 'viejo'])
  })
})

describe('parseMoney', () => {
  it('lee precios escritos como en Argentina', () => {
    expect(parseMoney('15.000')).toBe(15000)
    expect(parseMoney('15.000,50')).toBe(15000.5)
    expect(parseMoney('$ 1500')).toBe(1500)
    expect(parseMoney('1500.75')).toBe(1500.75)
  })
  it('rechaza lo que no es un precio válido', () => {
    expect(parseMoney('')).toBeNull()
    expect(parseMoney('0')).toBeNull()
    expect(parseMoney('12,345')).toBeNull()
    expect(parseMoney('abc')).toBeNull()
  })
})

describe('formatMoney y unidades', () => {
  it('muestra pesos con coma decimal', () => {
    expect(formatMoney('18000.00').replace(/\s/g, ' ')).toBe('$ 18.000,00')
  })
  it('nombra la unidad', () => {
    expect(serviceUnitLabel('inpatient_day')).toBe('Por día de internación')
  })
})
