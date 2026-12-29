import { describe, expect, it } from 'vitest'
import { administeredTimeError, administrationLabel, doseState, focusSlot, groupBySlot, opensAt, resolveTime, type Administration, type RoundPatient } from './roundRules'

const at = (iso: string) => new Date(iso)
const scheduled = '2026-12-30T08:00:00-03:00'

describe('doseState', () => {
  const dose = { scheduledAt: scheduled, administration: null }
  it('no se registra antes de la ventana', () => {
    expect(doseState(dose, at('2026-12-30T06:59:00-03:00'), 60, 30)).toBe('too_early')
    expect(doseState(dose, at('2026-12-30T07:00:00-03:00'), 60, 30)).toBe('due')
  })
  it('pasados los 30 minutos queda atrasada', () => {
    expect(doseState(dose, at('2026-12-30T08:30:00-03:00'), 60, 30)).toBe('due')
    expect(doseState(dose, at('2026-12-30T08:31:00-03:00'), 60, 30)).toBe('late')
  })
  it('una registrada muestra su estado', () => {
    const a = { status: 'not_administered' } as Administration
    expect(doseState({ scheduledAt: scheduled, administration: a }, at('2026-12-30T12:00:00-03:00'), 60, 30)).toBe('not_administered')
  })
  it('dice desde cuándo se puede registrar', () => {
    expect(opensAt(scheduled, 60)).toBe('07:00')
  })
})

describe('resolveTime', () => {
  it('elige el día más cercano al horario previsto', () => {
    expect(resolveTime('08:05', scheduled)).toBe('2026-12-30T08:05:00-03:00')
    expect(resolveTime('00:10', '2026-12-30T23:30:00-03:00')).toBe('2026-12-31T00:10:00-03:00')
    expect(resolveTime('23:50', '2026-12-31T00:10:00-03:00')).toBe('2026-12-30T23:50:00-03:00')
    expect(resolveTime('', scheduled)).toBeNull()
  })
})

describe('administeredTimeError', () => {
  const now = at('2026-12-30T09:00:00-03:00')
  it('no deja una hora futura ni muy anterior al horario', () => {
    expect(administeredTimeError('2026-12-30T09:10:00-03:00', now, scheduled, 120)).toBe('La hora no puede ser futura.')
    expect(administeredTimeError('2026-12-30T05:59:00-03:00', now, scheduled, 120)).toMatch(/demasiado anterior/)
    expect(administeredTimeError('2026-12-30T08:05:00-03:00', now, scheduled, 120)).toBeNull()
    expect(administeredTimeError('2026-12-30T02:00:00-03:00', now, null, 120)).toBeNull()
  })
})

describe('administrationLabel', () => {
  const base = { id: 'a', reasonCode: null, reasonNote: null, recordedBy: null, history: [], correctionReason: null }
  it('muestra la hora de registro solo si fue bastante después', () => {
    expect(administrationLabel({ ...base, status: 'administered', administeredAt: '2026-12-30T08:05:00-03:00', recordedAt: '2026-12-30T08:06:00-03:00' })).toBe(
      'Administrada 08:05',
    )
    expect(administrationLabel({ ...base, status: 'administered', administeredAt: '2026-12-30T08:05:00-03:00', recordedAt: '2026-12-30T09:40:00-03:00' })).toBe(
      'Administrada 08:05 · registrada 09:40',
    )
  })
  it('una no administrada muestra el motivo', () => {
    expect(administrationLabel({ ...base, status: 'not_administered', reasonCode: 'refused', administeredAt: null, recordedAt: scheduled })).toBe(
      'No administrada · Rechazo del paciente',
    )
  })
})

describe('groupBySlot y focusSlot', () => {
  const dose = (time: string, administered: boolean) => ({
    orderId: time,
    scheduledTime: time,
    scheduledAt: `2026-12-30T${time}:00-03:00`,
    medication: 'X',
    dose: '1',
    route: 'VO',
    version: 1,
    instructions: null,
    administration: administered ? ({ status: 'administered' } as Administration) : null,
  })
  const patients = [
    { patientId: 'p1', admissionId: 'a1', patientName: 'Ana', bed: null, prn: [], doses: [dose('08:00', true), dose('20:00', false)] },
    { patientId: 'p2', admissionId: 'a2', patientName: 'Bruno', bed: null, prn: [], doses: [dose('12:00', false), dose('08:00', true)] },
  ] as RoundPatient[]
  it('agrupa por horario, en orden', () => {
    const slots = groupBySlot(patients)
    expect(slots.map((s) => [s.time, s.items.length])).toEqual([
      ['08:00', 2],
      ['12:00', 1],
      ['20:00', 1],
    ])
  })
  it('muestra primero el horario con pendientes abiertos, o el próximo', () => {
    const slots = groupBySlot(patients)
    expect(focusSlot(slots, at('2026-12-30T12:10:00-03:00'), 60, 30)).toBe('12:00')
    expect(focusSlot(slots, at('2026-12-30T09:00:00-03:00'), 60, 30)).toBe('12:00')
    expect(focusSlot(slots, at('2026-12-30T19:30:00-03:00'), 60, 30)).toBe('12:00')
  })
})
