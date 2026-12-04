import { describe, expect, it } from 'vitest'
import { mendozaDateTime, mendozaInstant } from './agendaRules'
import { defaultSeriesEnd, newAppointmentSchema } from './appointmentForms'

const ok = {
  patientId: 'p1',
  sessionTypeId: 't1',
  date: '2027-01-11',
  time: '09:00',
  siteId: '',
  overbookReason: '',
  repeat: '0' as const,
  until: '2027-04-05',
}

describe('horas en Mendoza', () => {
  it('pasa un instante de la base a día y hora de Mendoza', () => {
    expect(mendozaDateTime('2027-01-11T12:00:00+00:00')).toEqual({ date: '2027-01-11', time: '09:00' })
    // Pasada la medianoche en UTC sigue siendo el día anterior en Mendoza.
    expect(mendozaDateTime('2027-01-12T02:30:00+00:00')).toEqual({ date: '2027-01-11', time: '23:30' })
  })

  it('arma el instante de un día y una hora de Mendoza, ida y vuelta', () => {
    expect(mendozaInstant('2027-01-11', '09:00:00')).toBe('2027-01-11T09:00:00-03:00')
    expect(mendozaDateTime(mendozaInstant('2027-01-11', '21:45'))).toEqual({ date: '2027-01-11', time: '21:45' })
  })
})

describe('nuevo turno', () => {
  const schema = newAppointmentSchema('2027-01-04', false)
  const overbook = newAppointmentSchema('2027-01-04', true)

  it('pide paciente y tipo de sesión', () => {
    expect(schema.safeParse(ok).success).toBe(true)
    expect(schema.safeParse({ ...ok, patientId: '' }).success).toBe(false)
    expect(schema.safeParse({ ...ok, sessionTypeId: '' }).success).toBe(false)
  })

  it('no acepta un día que ya pasó', () => {
    expect(schema.safeParse({ ...ok, date: '2027-01-03' }).success).toBe(false)
  })

  it('el sobreturno pide sede y el motivo es opcional', () => {
    expect(overbook.safeParse(ok).success).toBe(false)
    expect(overbook.safeParse({ ...ok, siteId: 's1' }).success).toBe(true)
  })

  it('una serie termina después del primer turno y dura hasta 12 meses', () => {
    expect(schema.safeParse({ ...ok, repeat: '1', until: '2027-01-11' }).success).toBe(false)
    expect(schema.safeParse({ ...ok, repeat: '2', until: '2028-02-01' }).success).toBe(false)
    expect(schema.safeParse({ ...ok, repeat: '1' }).success).toBe(true)
  })

  it('sugiere tres meses para una serie', () => {
    expect(defaultSeriesEnd('2027-01-11')).toBe('2027-04-05')
  })
})
