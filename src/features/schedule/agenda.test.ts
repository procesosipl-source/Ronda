import { describe, expect, it } from 'vitest'
import { addDays, formatLongDay, formatMinutes, formatShortDay, formatWeekRange, groupByDay, weekDays, weekStart } from './agendaRules'

describe('semanas de la agenda', () => {
  it('la semana empieza el lunes, también si hoy es domingo', () => {
    expect(weekStart('2027-01-06')).toBe('2027-01-04')
    expect(weekStart('2027-01-04')).toBe('2027-01-04')
    expect(weekStart('2027-01-10')).toBe('2027-01-04')
  })

  it('suma días cruzando meses y años', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04')
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
  })

  it('escribe fechas como pide la guía de diseño', () => {
    expect(formatShortDay('2027-01-04')).toBe('lun 4 ene')
    expect(formatLongDay('2027-01-04')).toBe('Lunes 4 de enero')
    expect(formatWeekRange('2027-01-04')).toBe('4 al 10 de enero de 2027')
    expect(formatWeekRange('2027-01-25')).toBe('25 al 31 de enero de 2027')
    expect(formatWeekRange('2027-03-29')).toBe('29 de marzo al 4 de abril de 2027')
    expect(formatWeekRange('2026-12-28')).toBe('28 de diciembre de 2026 al 3 de enero de 2027')
  })

  it('agrupa las franjas por día y deja vacíos los días sin franjas', () => {
    const days = weekDays('2027-01-04')
    const map = groupByDay(days, [{ slot_date: '2027-01-04' }, { slot_date: '2027-01-04' }, { slot_date: '2027-01-08' }])
    expect(map.get('2027-01-04')).toHaveLength(2)
    expect(map.get('2027-01-05')).toEqual([])
    expect([...map.keys()]).toEqual(days)
  })

  it('escribe duraciones en horas y minutos', () => {
    expect(formatMinutes(45)).toBe('45 minutos')
    expect(formatMinutes(60)).toBe('1 hora')
    expect(formatMinutes(90)).toBe('1 hora 30 minutos')
    expect(formatMinutes(120)).toBe('2 horas')
  })
})
