import { z } from 'zod'
import { addDays } from './agendaRules'

/**
 * Nuevo turno (flujo 04). Valida en la pantalla para avisar rápido; la base vuelve a validar todo:
 * que el horario esté libre, el estado del paciente y los permisos (regla 3).
 * `overbook`: el turno va fuera de los horarios, así que pide día, hora y sede.
 */
export function newAppointmentSchema(today: string, overbook: boolean) {
  return z
    .object({
      patientId: z.string().min(1, { message: 'Elegí el paciente.' }),
      sessionTypeId: z.string().min(1, { message: 'Elegí el tipo de sesión.' }),
      date: z
        .string()
        .min(1, { message: 'Elegí el día.' })
        .refine((value) => value >= today, { message: 'El turno no puede ser en un día que ya pasó.' }),
      time: z.string().regex(/^\d{2}:\d{2}$/, { message: 'Escribí la hora.' }),
      siteId: z.string(),
      overbookReason: z.string().trim(),
      repeat: z.enum(['0', '1', '2']),
      until: z.string(),
    })
    .refine((v) => !overbook || v.siteId !== '', { message: 'Elegí la sede.', path: ['siteId'] })
    .refine((v) => v.repeat === '0' || v.until > v.date, { message: 'La fecha de fin tiene que ser posterior al primer turno.', path: ['until'] })
    .refine((v) => v.repeat === '0' || v.until <= addDays(v.date, 365), { message: 'Una serie dura como máximo 12 meses.', path: ['until'] })
}
export type NewAppointmentValues = z.input<ReturnType<typeof newAppointmentSchema>>

/** Fecha de fin sugerida para una serie: tres meses (el caso más común). */
export function defaultSeriesEnd(firstDate: string): string {
  return addDays(firstDate, 7 * 12)
}
