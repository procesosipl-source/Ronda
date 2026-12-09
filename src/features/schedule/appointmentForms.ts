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

/** Cancelar un turno (flujo 06): motivo libre y obligatorio, y quién cancela. */
export const cancelSchema = z.object({
  reason: z.string().trim().min(1, { message: 'Escribí el motivo de la cancelación.' }),
  by: z.enum(['patient', 'institution'], { message: 'Elegí quién cancela.' }),
})
export type CancelValues = z.input<typeof cancelSchema>

/** "Corregir: sí vino" (ADR 0013): el motivo es obligatorio. */
export const correctNoShowSchema = z.object({
  reason: z.string().trim().min(1, { message: 'Escribí por qué se corrige.' }),
})
export type CorrectNoShowValues = z.input<typeof correctNoShowSchema>

/**
 * Reprogramar: un horario libre del día elegido o, si es fuera de horario, hora y sede a mano.
 * `manual` dice cuál de los dos caminos se usa.
 */
export function rescheduleSchema(today: string) {
  return z
    .object({
      date: z
        .string()
        .min(1, { message: 'Elegí el día.' })
        .refine((value) => value >= today, { message: 'El turno no puede ser en un día que ya pasó.' }),
      time: z.string().regex(/^\d{2}:\d{2}$/, { message: 'Elegí la hora.' }),
      manual: z.boolean(),
      siteId: z.string(),
      overbookReason: z.string().trim(),
    })
    .refine((v) => !v.manual || v.siteId !== '', { message: 'Elegí la sede.', path: ['siteId'] })
}
export type RescheduleValues = z.input<ReturnType<typeof rescheduleSchema>>

/** Rango de un bloqueo: días enteros o de una hora a otra. Sirve para profesionales y para sedes. */
export function blockSchema(today: string, needsSite: boolean) {
  return z
    .object({
      siteId: z.string(),
      allDay: z.boolean(),
      fromDate: z
        .string()
        .min(1, { message: 'Elegí el día.' })
        .refine((value) => value >= today, { message: 'No se bloquea un día que ya pasó.' }),
      fromTime: z.string(),
      toDate: z.string().min(1, { message: 'Elegí el día.' }),
      toTime: z.string(),
      reason: z.string().trim().min(1, { message: 'Escribí el motivo del bloqueo.' }),
    })
    .refine((v) => !needsSite || v.siteId !== '', { message: 'Elegí la sede.', path: ['siteId'] })
    .refine((v) => v.allDay || /^\d{2}:\d{2}$/.test(v.fromTime), { message: 'Escribí la hora.', path: ['fromTime'] })
    .refine((v) => v.allDay || /^\d{2}:\d{2}$/.test(v.toTime), { message: 'Escribí la hora.', path: ['toTime'] })
    .refine((v) => (v.allDay ? v.toDate >= v.fromDate : `${v.toDate} ${v.toTime}` > `${v.fromDate} ${v.fromTime}`), {
      message: 'El fin tiene que ser posterior al inicio.',
      path: ['toDate'],
    })
}
export type BlockValues = z.input<ReturnType<typeof blockSchema>>

/** Feriado propio de la institución. */
export function holidaySchema(today: string) {
  return z.object({
    date: z
      .string()
      .min(1, { message: 'Elegí el día.' })
      .refine((value) => value >= today, { message: 'Elegí un día de hoy en adelante.' }),
    name: z.string().trim().min(1, { message: 'Escribí el nombre.' }),
  })
}
export type HolidayValues = z.input<ReturnType<typeof holidaySchema>>
