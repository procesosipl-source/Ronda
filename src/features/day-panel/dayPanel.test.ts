import { describe, expect, it } from 'vitest'
import { countBy, groupAppointments, matchesSearch, myDayParts, pendingNoShows, professionalsToday, rowAction, statusTag, undoLabel, type DayAppointment } from './dayPanelRules'

const now = Date.parse('2027-01-11T11:00:00-03:00')
const at = (time: string) => `2027-01-11T${time}:00-03:00`

function appt(id: string, status: string, starts: string, extra: Partial<DayAppointment> = {}): DayAppointment {
  return {
    id,
    status,
    starts_at: at(starts),
    ends_at: at(`${String(Number(starts.slice(0, 2)) + 1).padStart(2, '0')}${starts.slice(2)}`),
    confirmed_at: null,
    arrived_at: null,
    started_at: null,
    professional_id: 'p1',
    ...extra,
  }
}

const day: DayAppointment[] = [
  appt('a', 'attended', '08:00'),
  appt('b', 'in_progress', '10:30', { started_at: at('10:35') }),
  appt('c', 'waiting', '10:45', { arrived_at: at('10:40'), professional_id: 'p2' }),
  appt('d', 'waiting', '11:00', { arrived_at: at('10:56'), professional_id: 'p2' }),
  appt('e', 'confirmed', '12:00', { confirmed_at: at('09:00'), professional_id: 'p3' }),
  appt('f', 'scheduled', '09:00', { professional_id: 'p3' }),
  appt('g', 'cancelled', '13:00'),
  appt('h', 'no_show', '07:00'),
]

describe('panel de turnos', () => {
  it('agrupa por dónde está el paciente, en el orden de la pantalla', () => {
    const groups = groupAppointments(day, 'all', now)
    expect(groups.map((g) => [g.key, g.items.map((a) => a.id)])).toEqual([
      ['in_progress', ['b']],
      ['waiting', ['c', 'd']],
      ['upcoming', ['f', 'e']],
      ['no_show', ['h']],
    ])
  })

  it('los atendidos se ven con su filtro y los cancelados nunca', () => {
    expect(groupAppointments(day, 'attended', now).map((g) => g.key)).toEqual(['attended'])
    expect(groupAppointments(day, 'all', now).flatMap((g) => g.items).some((a) => a.id === 'g')).toBe(false)
  })

  it('cuenta la sala de espera, las esperas largas y los sin confirmar', () => {
    expect(countBy(day, 'waiting', now)).toBe(2)
    expect(countBy(day, 'long_wait', now)).toBe(1)
    expect(countBy(day, 'unconfirmed', now)).toBe(1)
  })

  it('pone la etiqueta según el estado y el tiempo', () => {
    expect(statusTag(day[1] as DayAppointment, now)).toEqual({ text: '25 min', tone: 'brand' })
    expect(statusTag(day[2] as DayAppointment, now)).toEqual({ text: 'Espera 20 min', tone: 'warn' })
    expect(statusTag(day[3] as DayAppointment, now)).toEqual({ text: 'Espera 4 min', tone: 'neutral' })
    expect(statusTag(day[4] as DayAppointment, now)).toEqual({ text: 'Confirmó', tone: 'ok' })
    expect(statusTag(day[5] as DayAppointment, now)).toEqual({ text: 'Demora 120 min', tone: 'warn' })
    expect(statusTag(day[7] as DayAppointment, now)).toEqual({ text: 'Ausente', tone: 'danger' })
  })

  it('un solo botón por fila', () => {
    expect(['scheduled', 'confirmed', 'waiting', 'in_progress', 'attended', 'no_show'].map(rowAction)).toEqual(['arrive', 'arrive', 'start', 'finish', null, null])
  })

  it('avisa los turnos que terminaron sin que nadie los marque', () => {
    expect(pendingNoShows(day, now)).toBe(1)
    expect(pendingNoShows(day, Date.parse(at('09:30')))).toBe(0)
  })

  it('dice qué hace cada profesional', () => {
    const result = professionalsToday(day, now, (instant) => instant.slice(11, 16))
    expect(result.map((p) => [p.professionalId, p.state.text, `${p.attended} de ${p.total}`])).toEqual([
      ['p1', 'En consulta', '1 de 3'],
      ['p2', 'Le esperan', '0 de 2'],
      ['p3', 'Libre hasta 12:00', '0 de 2'],
    ])
  })

  it('ofrece deshacer solo el último paso que se puede deshacer', () => {
    expect(undoLabel('waiting')).toBe('Deshacer la llegada')
    expect(undoLabel('attended')).toBeNull()
    expect(undoLabel('scheduled')).toBeNull()
  })
})

describe('sala de espera y mi día', () => {
  const patient = { first_name: 'Valentín', last_name: 'Núñez', chosen_name: 'Vale', document_number: '45.333.403' }

  it('el buscador encuentra por nombre, nombre elegido, apellido o documento, sin acentos ni puntos', () => {
    expect(matchesSearch(patient, 'nunez')).toBe(true)
    expect(matchesSearch(patient, 'Vale Nú')).toBe(true)
    expect(matchesSearch(patient, '45333')).toBe(true)
    expect(matchesSearch(patient, 'valentin')).toBe(true)
    expect(matchesSearch(patient, 'gomez')).toBe(false)
    expect(matchesSearch(null, 'x')).toBe(false)
    expect(matchesSearch(null, '  ')).toBe(true)
  })

  it('arma Mi día: en consulta, siguiente (primero quien espera) y más tarde', () => {
    const parts = myDayParts(day)
    expect(parts.current?.id).toBe('b')
    expect(parts.next?.id).toBe('c')
    expect(parts.later.map((a) => a.id)).toEqual(['f', 'd', 'e'])
    expect(parts.attended).toBe(1)
  })

  it('si nadie espera, sigue el próximo turno por llegar', () => {
    const parts = myDayParts(day.filter((a) => a.status !== 'waiting' && a.status !== 'in_progress'))
    expect(parts.current).toBeNull()
    expect(parts.next?.id).toBe('f')
  })
})
