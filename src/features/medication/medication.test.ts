import { describe, expect, it } from 'vitest'
import { medicationLabel, parseTimes, scheduleLabel, splitOrders, type MedicationOrder } from './medicationRules'

describe('parseTimes', () => {
  it('lee horarios escritos de varias formas y los ordena', () => {
    expect(parseTimes('20, 8:00 14.30')).toEqual({ times: ['08:00', '14:30', '20:00'] })
    expect(parseTimes('0800;22h')).toEqual({ times: ['08:00', '22:00'] })
    expect(parseTimes('  ')).toEqual({ times: [] })
  })
  it('rechaza horas inválidas y repetidas', () => {
    expect(parseTimes('25:00')).toEqual({ error: '"25:00" no es un horario. Escribilo como 08:00.' })
    expect(parseTimes('8:75')).toHaveProperty('error')
    expect(parseTimes('mañana')).toHaveProperty('error')
    expect(parseTimes('8, 08:00')).toEqual({ error: 'El horario 08:00 está repetido.' })
  })
})

describe('etiquetas', () => {
  it('muestra los horarios o la toma a demanda', () => {
    expect(scheduleLabel({ isPrn: false, prnIndication: null, times: ['08:00', '20:00'] })).toBe('08:00 · 20:00')
    expect(scheduleLabel({ isPrn: true, prnIndication: 'Ante insomnio', times: [] })).toBe('A demanda: Ante insomnio')
  })
  it('suma la presentación al nombre', () => {
    expect(medicationLabel({ medicationName: 'Sertralina', presentation: '50 mg' })).toBe('Sertralina 50 mg')
    expect(medicationLabel({ medicationName: 'Sertralina', presentation: null })).toBe('Sertralina')
  })
})

describe('splitOrders', () => {
  it('separa vigentes de cerrados', () => {
    const base = { validFrom: '2026-12-01T10:00:00Z' } as MedicationOrder
    const { current, past } = splitOrders([
      { ...base, id: 'a', validTo: null },
      { ...base, id: 'b', validTo: '2026-12-02T10:00:00Z' },
    ])
    expect(current.map((o) => o.id)).toEqual(['a'])
    expect(past.map((o) => o.id)).toEqual(['b'])
  })
})
