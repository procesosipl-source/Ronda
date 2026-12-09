import { describe, expect, it } from 'vitest'
import { attendanceKind, attendanceStatusLabel, attendanceSummary, canCorrectNoShow, daysBetween, windowStart, type HistoryAppointment } from './attendanceRules'

function row(status: string, extra: Partial<HistoryAppointment> = {}): HistoryAppointment {
  return { status, starts_at: '2026-12-01T13:00:00Z', cancelled_by_institution: null, no_show_by_system: false, no_show_corrected_at: null, ...extra }
}

describe('attendanceKind', () => {
  it('separa las cancelaciones según quién canceló', () => {
    expect(attendanceKind(row('cancelled', { cancelled_by_institution: true }))).toBe('cancelled_institution')
    expect(attendanceKind(row('cancelled', { cancelled_by_institution: false }))).toBe('cancelled_patient')
  })

  it('no cuenta reprogramados ni turnos pendientes', () => {
    expect(attendanceKind(row('rescheduled'))).toBeNull()
    expect(attendanceKind(row('scheduled'))).toBeNull()
  })
})

describe('attendanceSummary', () => {
  it('cuenta cada caso y calcula la asistencia sin las cancelaciones', () => {
    const summary = attendanceSummary([
      row('attended'),
      row('attended'),
      row('attended'),
      row('no_show'),
      row('cancelled', { cancelled_by_institution: false }),
      row('cancelled', { cancelled_by_institution: true }),
      row('rescheduled'),
    ])
    expect(summary).toEqual({ attended: 3, no_show: 1, cancelled_patient: 1, cancelled_institution: 1, rate: 75 })
  })

  it('sin atendidos ni ausentes no hay porcentaje', () => {
    expect(attendanceSummary([row('cancelled')]).rate).toBeNull()
  })
})

describe('attendanceStatusLabel', () => {
  it('dice si el ausente lo marcó el sistema', () => {
    expect(attendanceStatusLabel(row('no_show', { no_show_by_system: true }))).toBe('Ausente · marcado por el sistema')
    expect(attendanceStatusLabel(row('no_show'))).toBe('Ausente')
  })

  it('dice si un atendido era un ausente corregido', () => {
    expect(attendanceStatusLabel(row('attended', { no_show_corrected_at: '2026-12-02T12:00:00Z' }))).toBe('Atendido · corregido')
  })
})

describe('canCorrectNoShow', () => {
  it('deja corregir dentro del plazo de la institución', () => {
    expect(canCorrectNoShow('no_show', '2026-12-02', '2026-12-09', 7)).toBe(true)
    expect(canCorrectNoShow('no_show', '2026-12-01', '2026-12-09', 7)).toBe(false)
    expect(canCorrectNoShow('no_show', '2026-12-01', '2026-12-09', 14)).toBe(true)
  })

  it('solo corrige ausentes', () => {
    expect(canCorrectNoShow('attended', '2026-12-08', '2026-12-09', 7)).toBe(false)
  })
})

describe('fechas', () => {
  it('cuenta días entre fechas', () => {
    expect(daysBetween('2026-12-01', '2026-12-09')).toBe(8)
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('la ventana arranca seis meses antes', () => {
    expect(windowStart('2026-12-09')).toBe('2026-06-09')
  })
})
