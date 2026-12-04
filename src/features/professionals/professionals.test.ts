import { describe, expect, it } from 'vitest'
import { careTeamSchema, professionalRow, professionalSchema, scheduleSchema } from './professionalForms'
import { disciplineColorClass, formatLicense, formatWeekdays, summarizeSchedule, teamRoleLabel, teamRoleOrder } from './professionalRules'

const base = {
  firstName: 'Laura',
  lastName: 'Funes',
  disciplineId: 'd1',
  licenseKind: '' as const,
  licenseProvince: 'AR-M',
  licenseNumber: '',
  phone: '',
  email: '',
  appointmentMinutes: '',
}

describe('matrícula', () => {
  it('se muestra con su tipo y, si es provincial, con la provincia', () => {
    expect(formatLicense({ license_kind: 'national', license_province: null, license_number: '98765' })).toBe('MN 98765')
    expect(formatLicense({ license_kind: 'provincial', license_province: 'AR-M', license_number: '1234' })).toBe('MP 1234 (Mendoza)')
    expect(formatLicense({ license_kind: null, license_province: null, license_number: null })).toBe('Sin matrícula')
  })

  it('con tipo pide el número, y la provincial pide la provincia', () => {
    expect(professionalSchema.safeParse({ ...base, licenseKind: 'national' }).success).toBe(false)
    expect(professionalSchema.safeParse({ ...base, licenseKind: 'provincial', licenseNumber: '1', licenseProvince: '' }).success).toBe(false)
    expect(professionalSchema.safeParse({ ...base, licenseKind: 'national', licenseNumber: '1' }).success).toBe(true)
    expect(professionalSchema.safeParse(base).success).toBe(true)
  })

  it('sin tipo no se guarda número ni provincia; la nacional no guarda provincia', () => {
    expect(professionalRow({ ...base, licenseNumber: '999' })).toMatchObject({ license_kind: null, license_number: null, license_province: null })
    expect(professionalRow({ ...base, licenseKind: 'national', licenseNumber: '5' })).toMatchObject({ license_kind: 'national', license_province: null })
  })
})

describe('duración de los turnos', () => {
  it('es opcional y, si está, va entre 5 y 480 minutos', () => {
    expect(professionalSchema.safeParse({ ...base, appointmentMinutes: '30' }).success).toBe(true)
    expect(professionalSchema.safeParse({ ...base, appointmentMinutes: '3' }).success).toBe(false)
    expect(professionalSchema.safeParse({ ...base, appointmentMinutes: '45.5' }).success).toBe(false)
    expect(professionalRow({ ...base, appointmentMinutes: '' }).appointment_minutes).toBeNull()
    expect(professionalRow({ ...base, appointmentMinutes: '50' }).appointment_minutes).toBe(50)
  })
})

describe('horarios', () => {
  it('junta días seguidos en tramos de tres o más', () => {
    expect(formatWeekdays([5, 1, 2, 3, 4])).toBe('Lun a Vie')
    expect(formatWeekdays([1, 3, 5])).toBe('Lun, Mié y Vie')
    expect(formatWeekdays([1, 2, 3, 5])).toBe('Lun a Mié y Vie')
    expect(formatWeekdays([2, 3])).toBe('Mar y Mié')
    expect(formatWeekdays([4])).toBe('Jue')
  })

  it('resume los horarios juntando días con la misma franja y sede', () => {
    const centro = { name: 'Sede Centro' }
    expect(
      summarizeSchedule([
        { weekday: 3, start_time: '09:00:00', end_time: '13:00:00', site: centro },
        { weekday: 1, start_time: '09:00:00', end_time: '13:00:00', site: centro },
        { weekday: 5, start_time: '14:00:00', end_time: '18:00:00', site: { name: 'Sede Chacras' } },
      ]),
    ).toEqual(['Lun y Mié · 09:00 a 13:00 · Sede Centro', 'Vie · 14:00 a 18:00 · Sede Chacras'])
  })

  it('valida días, franja y que no empiece en el pasado', () => {
    const schema = scheduleSchema('2026-12-04')
    const ok = { siteId: 's1', weekdays: [1, 3], startTime: '09:00', endTime: '13:00', validFrom: '2026-12-04' }
    expect(schema.safeParse(ok).success).toBe(true)
    expect(schema.safeParse({ ...ok, weekdays: [] }).success).toBe(false)
    expect(schema.safeParse({ ...ok, weekdays: [8] }).success).toBe(false)
    expect(schema.safeParse({ ...ok, endTime: '09:00' }).success).toBe(false)
    expect(schema.safeParse({ ...ok, validFrom: '2026-12-03' }).success).toBe(false)
  })
})

describe('equipo tratante', () => {
  it('no acepta una fecha de inicio futura', () => {
    const schema = careTeamSchema('2026-12-04')
    expect(schema.safeParse({ professionalId: 'p1', teamRole: 'lead', validFrom: '2026-12-04' }).success).toBe(true)
    expect(schema.safeParse({ professionalId: 'p1', teamRole: 'lead', validFrom: '2026-12-05' }).success).toBe(false)
    expect(schema.safeParse({ professionalId: '', teamRole: 'lead', validFrom: '2026-12-04' }).success).toBe(false)
  })

  it('muestra primero a quien está a cargo y nombra los roles en español', () => {
    expect(['consultant', 'lead', 'treating'].sort((a, b) => teamRoleOrder(a) - teamRoleOrder(b))).toEqual(['lead', 'treating', 'consultant'])
    expect(teamRoleLabel('lead')).toBe('Profesional a cargo')
  })

  it('las disciplinas que agrega la institución van en gris', () => {
    expect(disciplineColorClass('psychiatry')).toBe('bg-discipline-psychiatry')
    expect(disciplineColorClass(null)).toBe('bg-ink-3')
  })
})
