import { describe, expect, it } from 'vitest'
import { outOfRangeLabel, parseBloodPressure, parseVital, vitalsSummary } from './nursingRules'

describe('parseBloodPressure', () => {
  it('lee 120/80 y variantes', () => {
    expect(parseBloodPressure('120/80')).toEqual({ systolic: 120, diastolic: 80 })
    expect(parseBloodPressure(' 110 - 70 ')).toEqual({ systolic: 110, diastolic: 70 })
    expect(parseBloodPressure('')).toBeNull()
  })
  it('rechaza formatos y valores imposibles', () => {
    expect(parseBloodPressure('120')).toEqual({ error: 'Escribila como 120/80.' })
    expect(parseBloodPressure('80/120')).toEqual({ error: 'La máxima tiene que ser mayor que la mínima.' })
  })
})

describe('parseVital', () => {
  it('acepta coma decimal en la temperatura', () => {
    expect(parseVital('36,5', 30, 45, false)).toBe(36.5)
    expect(parseVital('', 30, 45, false)).toBeNull()
  })
  it('controla enteros y rangos posibles', () => {
    expect(parseVital('80,5', 20, 250)).toEqual({ error: 'Escribí un número entero.' })
    expect(parseVital('300', 20, 250)).toEqual({ error: 'Tiene que estar entre 20 y 250.' })
    expect(parseVital('abc', 30, 45, false)).toHaveProperty('error')
  })
})

describe('resúmenes', () => {
  it('arma el resumen de los signos cargados', () => {
    expect(vitalsSummary({ systolic: 120, diastolic: 80, temperature: 36.5, heartRate: 78, spo2: 97 })).toBe('TA 120/80 · 36,5 °C · FC 78 · Sat 97 %')
    expect(vitalsSummary({ systolic: null, diastolic: null, temperature: null, heartRate: 90, spo2: null })).toBe('FC 90')
  })
  it('nombra los fuera de rango', () => {
    expect(outOfRangeLabel(['temperature', 'spo2'])).toBe('Temperatura, Saturación')
  })
})
