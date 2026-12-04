import { describe, expect, it } from 'vitest'
import { blockInstants, blockSpanForDay, formatBlockRange, mendozaDateTime, mendozaInstant, rangesOverlap } from './agendaRules'
import { blockSchema, cancelSchema, defaultSeriesEnd, newAppointmentSchema } from './appointmentForms'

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

describe('bloqueos', () => {
  const at = (date: string, time: string) => mendozaInstant(date, time)

  it('un turno que termina cuando empieza el bloqueo no queda adentro', () => {
    expect(rangesOverlap(at('2027-01-11', '09:00'), at('2027-01-11', '09:45'), at('2027-01-11', '09:45'), at('2027-01-11', '11:00'))).toBe(false)
    expect(rangesOverlap(at('2027-01-11', '09:00'), at('2027-01-11', '09:45'), at('2027-01-11', '09:30'), at('2027-01-11', '11:00'))).toBe(true)
  })

  it('muestra qué parte de cada día está bloqueada', () => {
    const start = at('2027-01-11', '15:00')
    const end = at('2027-01-13', '10:00')
    expect(blockSpanForDay(start, end, '2027-01-10')).toBeNull()
    expect(blockSpanForDay(start, end, '2027-01-11')).toEqual({ from: '15:00', to: '24:00', allDay: false })
    expect(blockSpanForDay(start, end, '2027-01-12')).toEqual({ from: '00:00', to: '24:00', allDay: true })
    expect(blockSpanForDay(start, end, '2027-01-13')).toEqual({ from: '00:00', to: '10:00', allDay: false })
    expect(blockSpanForDay(start, end, '2027-01-14')).toBeNull()
  })

  it('arma los rangos de días enteros y de horas', () => {
    expect(blockInstants({ allDay: true, fromDate: '2027-01-11', fromTime: '', toDate: '2027-01-15', toTime: '' })).toEqual({
      startsAt: '2027-01-11T00:00:00-03:00',
      endsAt: '2027-01-16T00:00:00-03:00',
    })
    expect(formatBlockRange('2027-01-11T00:00:00-03:00', '2027-01-16T00:00:00-03:00')).toBe('Del lunes 11 de enero al viernes 15 de enero')
    expect(formatBlockRange('2027-01-11T00:00:00-03:00', '2027-01-12T00:00:00-03:00')).toBe('Lunes 11 de enero, todo el día')
    expect(formatBlockRange(at('2027-01-13', '11:00'), at('2027-01-13', '13:00'))).toBe('Miércoles 13 de enero, de 11:00 a 13:00')
  })

  it('pide motivo y un fin posterior al inicio', () => {
    const schema = blockSchema('2027-01-04', false)
    const base = { siteId: '', allDay: false, fromDate: '2027-01-11', fromTime: '11:00', toDate: '2027-01-11', toTime: '13:00', reason: 'Reunión' }
    expect(schema.safeParse(base).success).toBe(true)
    expect(schema.safeParse({ ...base, toTime: '10:00' }).success).toBe(false)
    expect(schema.safeParse({ ...base, reason: '  ' }).success).toBe(false)
    expect(schema.safeParse({ ...base, allDay: true, fromTime: '', toTime: '' }).success).toBe(true)
    expect(blockSchema('2027-01-04', true).safeParse(base).success).toBe(false)
  })

  it('cancelar pide motivo y quién cancela', () => {
    expect(cancelSchema.safeParse({ reason: 'Viaja', by: 'patient' }).success).toBe(true)
    expect(cancelSchema.safeParse({ reason: ' ', by: 'patient' }).success).toBe(false)
    expect(cancelSchema.safeParse({ reason: 'Viaja', by: '' }).success).toBe(false)
  })
})
