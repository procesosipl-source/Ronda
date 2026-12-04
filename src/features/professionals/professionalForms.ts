import { z } from 'zod'
import { licenseKinds, teamRoles, weekdays } from './professionalRules'

/**
 * Formularios de profesionales, horarios y equipo tratante. Validan en la pantalla para avisar
 * rápido; la base vuelve a validar todo (regla 3). `today` (AAAA-MM-DD) permite testear las fechas.
 */

const optionalEmail = z.union([
  z.literal(''),
  z.string().trim().pipe(z.email({ message: 'Revisá el email: parece que le falta algo.' })),
])

export const professionalSchema = z
  .object({
    firstName: z.string().trim().min(1, { message: 'Escribí el nombre.' }),
    lastName: z.string().trim().min(1, { message: 'Escribí el apellido.' }),
    disciplineId: z.string().min(1, { message: 'Elegí la disciplina.' }),
    licenseKind: z.union([z.enum(licenseKinds), z.literal('')]),
    licenseProvince: z.string(),
    licenseNumber: z.string().trim(),
    phone: z.string().trim(),
    email: optionalEmail,
    /** Vacío = usa la duración de la clínica. */
    appointmentMinutes: z
      .string()
      .trim()
      .refine((value) => value === '' || (/^\d+$/.test(value) && Number(value) >= 5 && Number(value) <= 480), {
        message: 'Escribí una duración entre 5 y 480 minutos, o dejala vacía.',
      }),
  })
  .refine((v) => v.licenseKind === '' || v.licenseNumber !== '', {
    message: 'Escribí el número de matrícula.',
    path: ['licenseNumber'],
  })
  .refine((v) => v.licenseKind !== 'provincial' || v.licenseProvince !== '', {
    message: 'Elegí la provincia de la matrícula.',
    path: ['licenseProvince'],
  })
export type ProfessionalValues = z.input<typeof professionalSchema>

/** Lo que se guarda en la base: sin tipo de matrícula no va número ni provincia, y al revés. */
export function professionalRow(values: ProfessionalValues) {
  const v = professionalSchema.parse(values)
  const hasLicense = v.licenseKind !== ''
  return {
    first_name: v.firstName,
    last_name: v.lastName,
    discipline_id: v.disciplineId,
    license_kind: hasLicense ? v.licenseKind : null,
    license_province: v.licenseKind === 'provincial' ? v.licenseProvince : null,
    license_number: hasLicense ? v.licenseNumber : null,
    phone: v.phone === '' ? null : v.phone,
    email: v.email === '' ? null : v.email.toLowerCase(),
    appointment_minutes: v.appointmentMinutes === '' ? null : Number(v.appointmentMinutes),
  }
}

/** Uno o varios días con la misma franja y sede. Cada día queda como un horario aparte. */
export function scheduleSchema(today: string) {
  return z
    .object({
      siteId: z.string().min(1, { message: 'Elegí la sede.' }),
      weekdays: z.array(z.number().int().refine((day) => (weekdays as readonly number[]).includes(day))).min(1, { message: 'Elegí al menos un día.' }),
      startTime: z.string().regex(/^\d{2}:\d{2}$/, { message: 'Escribí la hora de inicio.' }),
      endTime: z.string().regex(/^\d{2}:\d{2}$/, { message: 'Escribí la hora de fin.' }),
      validFrom: z
        .string()
        .min(1, { message: 'Escribí desde cuándo rige.' })
        .refine((value) => value >= today, { message: 'Un horario nuevo rige desde hoy o desde una fecha futura.' }),
    })
    .refine((v) => v.startTime < v.endTime, { message: 'La hora de fin tiene que ser posterior a la de inicio.', path: ['endTime'] })
}
export type ScheduleValues = z.input<ReturnType<typeof scheduleSchema>>

export function careTeamSchema(today: string) {
  return z.object({
    professionalId: z.string().min(1, { message: 'Elegí el profesional.' }),
    teamRole: z.enum(teamRoles, { message: 'Elegí el rol en el equipo.' }),
    validFrom: z
      .string()
      .min(1, { message: 'Escribí desde cuándo integra el equipo.' })
      .refine((value) => value <= today, { message: 'La fecha de inicio no puede ser futura.' }),
  })
}
export type CareTeamValues = z.input<ReturnType<typeof careTeamSchema>>

export const endCareTeamSchema = z.object({ reason: z.string().trim() })
export type EndCareTeamValues = z.input<typeof endCareTeamSchema>
