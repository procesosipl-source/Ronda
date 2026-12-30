import { describe, expect, it } from 'vitest'
import { daysLabel, daysProgress, groupByRoom, inpatientAlertItems, isVisibleAdmission, occupancySummary, type BedRow } from './inpatientRules'

const bed = (id: string, room: string, admission: BedRow['admission'] = null): BedRow => ({
  bedId: id,
  bedName: `Cama ${id}`,
  roomId: room,
  roomName: `Habitación ${room}`,
  siteName: 'Sede',
  admission,
})

describe('internación', () => {
  it('cuenta los días y avisa lo que queda', () => {
    expect(daysLabel({ elapsed: 10, authorized: 12, remaining: 2 })).toBe('Día 10 de 12 · quedan 2')
    expect(daysLabel({ elapsed: 11, authorized: 12, remaining: 1 })).toBe('Día 11 de 12 · queda 1')
    expect(daysLabel({ elapsed: 12, authorized: 12, remaining: 0 })).toBe('Día 12 de 12 · hoy vence')
    expect(daysLabel({ elapsed: 15, authorized: 12, remaining: -3 })).toBe('Día 15 de 12 · excede 3')
    expect(daysLabel({ elapsed: 3, authorized: null, remaining: null })).toBe('Día 3 · pendiente de autorización')
  })

  it('la barra llega al 100 como tope', () => {
    expect(daysProgress({ elapsed: 6, authorized: 12 })).toBe(50)
    expect(daysProgress({ elapsed: 20, authorized: 12 })).toBe(100)
    expect(daysProgress({ elapsed: 2, authorized: null })).toBe(100)
  })

  it('agrupa las camas por habitación y cuenta la ocupación', () => {
    const hidden = { hidden: true as const }
    const beds = [bed('1', 'a'), bed('2', 'a', hidden), bed('3', 'b')]
    expect(groupByRoom(beds).map((r) => [r.roomName, r.beds.length])).toEqual([
      ['Habitación a', 2],
      ['Habitación b', 1],
    ])
    expect(occupancySummary(beds)).toEqual({ total: 3, occupied: 1, free: 2 })
    expect(isVisibleAdmission(hidden)).toBe(false)
    expect(isVisibleAdmission(null)).toBe(false)
  })
})

describe('inpatientAlertItems', () => {
  it('sin avisos no muestra nada', () => {
    expect(inpatientAlertItems({ warning: 0, exceeded: 0, pending: 0 })).toEqual([])
  })
  it('pone primero las excedidas y usa singular y plural', () => {
    const items = inpatientAlertItems({ warning: 2, exceeded: 1, pending: 1 })
    expect(items.map((i) => i.title)).toEqual([
      '1 internación pasó los días autorizados',
      '2 internaciones con pocos días autorizados',
      '1 internación sin días autorizados',
    ])
    expect(items[0]?.tone).toBe('danger')
  })
})
