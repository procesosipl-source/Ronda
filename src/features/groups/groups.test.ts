import { describe, expect, it } from 'vitest'
import { activitiesOnWeekday, attendanceSummary, enrolledOn, markAll, scheduleLabel, signProblem, splitMarks } from './groupRules'

describe('scheduleLabel', () => {
  it('arma el día y la hora del grupo', () => {
    expect(scheduleLabel(2, '18:00:00')).toBe('Martes 18:00')
    expect(scheduleLabel(2, null)).toBe('Martes')
    expect(scheduleLabel(null, null)).toBe('Sin día fijo')
  })
})

describe('enrolledOn', () => {
  it('lista quienes estaban inscriptos ese día', () => {
    const enrollments = [
      { id: 'vigente', valid_from: '2026-12-01', valid_to: null },
      { id: 'nuevo', valid_from: '2026-12-20', valid_to: null },
      { id: 'baja', valid_from: '2026-11-01', valid_to: '2026-12-05' },
    ]
    expect(enrolledOn(enrollments, '2026-12-10').map((e) => e.id)).toEqual(['vigente'])
    expect(enrolledOn(enrollments, '2026-12-05').map((e) => e.id)).toEqual(['vigente', 'baja'])
  })
})

describe('asistencia', () => {
  it('"Todos presentes" y después se corrige una excepción', () => {
    const marks = { ...markAll(['a', 'b', 'c'], 'present'), b: 'absent' as const }
    expect(splitMarks(marks)).toEqual({ present: ['a', 'c'], absent: ['b'] })
  })

  it('no deja firmar sin tema ni con inscriptos sin marcar', () => {
    expect(signProblem('', ['a'], { a: 'present' })).toBe('Cargá el tema trabajado antes de firmar.')
    expect(signProblem('Tema', ['a', 'b', 'c'], { a: 'present' })).toBe('Falta marcar la asistencia de 2 inscriptos.')
    expect(signProblem('Tema', ['a'], { a: 'absent' })).toBeNull()
  })

  it('resume cuántos vinieron', () => {
    expect(attendanceSummary([{ present: true }, { present: false }, { present: true }])).toBe('2 presentes de 3')
  })
})

describe('activitiesOnWeekday', () => {
  it('da las actividades vigentes de ese día', () => {
    const list = [
      { id: 'martes', weekday: 2, deleted_at: null },
      { id: 'terminada', weekday: 2, deleted_at: '2026-12-01T00:00:00Z' },
      { id: 'jueves', weekday: 4, deleted_at: null },
    ]
    expect(activitiesOnWeekday(list, 2).map((a) => a.id)).toEqual(['martes'])
  })
})
