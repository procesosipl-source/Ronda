/**
 * Cuentas de fechas de la agenda. Las fechas van como "AAAA-MM-DD" (día de Mendoza) y se calculan
 * en UTC al mediodía, para que ningún cambio de zona horaria corra un día.
 */

const shortWeekdays = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const longWeekdays = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const shortMonths = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const longMonths = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

function toDate(isoDate: string): Date {
  return new Date(`${isoDate}T12:00:00Z`)
}

function toIso(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function addDays(isoDate: string, days: number): string {
  const date = toDate(isoDate)
  date.setUTCDate(date.getUTCDate() + days)
  return toIso(date)
}

/** Lunes de la semana de esa fecha. */
export function weekStart(isoDate: string): string {
  const day = toDate(isoDate).getUTCDay() // 0 = domingo
  return addDays(isoDate, day === 0 ? -6 : 1 - day)
}

/** Los siete días de la semana, de lunes a domingo. */
export function weekDays(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i))
}

/** "lun 4 ene" (docs/diseno.md, fechas cortas). */
export function formatShortDay(isoDate: string): string {
  const date = toDate(isoDate)
  return `${shortWeekdays[date.getUTCDay()]} ${date.getUTCDate()} ${shortMonths[date.getUTCMonth()]}`
}

/** "Lunes 4 de enero" (docs/diseno.md, fechas largas). */
export function formatLongDay(isoDate: string): string {
  const date = toDate(isoDate)
  return `${longWeekdays[date.getUTCDay()]} ${date.getUTCDate()} de ${longMonths[date.getUTCMonth()]}`
}

/** "4 al 10 de enero de 2027", o "28 de diciembre de 2026 al 3 de enero de 2027" si cruza de mes o de año. */
export function formatWeekRange(monday: string): string {
  const a = toDate(monday)
  const b = toDate(addDays(monday, 6))
  const end = `${b.getUTCDate()} de ${longMonths[b.getUTCMonth()]} de ${b.getUTCFullYear()}`
  if (a.getUTCFullYear() !== b.getUTCFullYear()) return `${a.getUTCDate()} de ${longMonths[a.getUTCMonth()]} de ${a.getUTCFullYear()} al ${end}`
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${a.getUTCDate()} de ${longMonths[a.getUTCMonth()]} al ${end}`
  return `${a.getUTCDate()} al ${end}`
}

/** Agrupa franjas por día, en el orden de los días pedidos (los días sin franjas quedan vacíos). */
export function groupByDay<T extends { slot_date: string }>(days: readonly string[], slots: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>(days.map((day) => [day, []]))
  for (const slot of slots) map.get(slot.slot_date)?.push(slot)
  return map
}

/** "45 minutos", "1 hora", "1 hora 30 minutos". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  const h = hours === 0 ? '' : hours === 1 ? '1 hora' : `${hours} horas`
  const m = rest === 0 ? '' : `${rest} minutos`
  return [h, m].filter((part) => part !== '').join(' ') || '0 minutos'
}

// ---------------------------------------------------------------------------
// Horas de los turnos. La base guarda instantes (UTC); se muestran en hora de Mendoza.
// ---------------------------------------------------------------------------
const mendozaParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Argentina/Mendoza',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** Día ("AAAA-MM-DD") y hora ("HH:MM") en Mendoza de un instante. */
export function mendozaDateTime(instant: string): { date: string; time: string } {
  const parts = Object.fromEntries(mendozaParts.formatToParts(new Date(instant)).map((p) => [p.type, p.value]))
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }
}

/**
 * Instante de un día y una hora de Mendoza, para mandar a la base. Argentina usa UTC-3 todo el año
 * (sin horario de verano desde 2009); si eso cambiara, esta es la única función a tocar.
 */
export function mendozaInstant(date: string, time: string): string {
  return `${date}T${time.slice(0, 5)}:00-03:00`
}

/** Estados del turno (flujos 05 y 06). Coinciden con el check de la base. */
export const appointmentStatusLabels: Record<string, string> = {
  scheduled: 'Programado',
  confirmed: 'Confirmado',
  waiting: 'En sala de espera',
  in_progress: 'En consulta',
  attended: 'Atendido',
  no_show: 'Ausente',
  cancelled: 'Cancelado',
  rescheduled: 'Reprogramado',
}

/** Frecuencias de los turnos recurrentes. */
export const repeatOptions = [
  { value: '0', label: 'No se repite' },
  { value: '1', label: 'Cada semana' },
  { value: '2', label: 'Cada 2 semanas' },
] as const

// ---------------------------------------------------------------------------
// Bloqueos (semana 12)
// ---------------------------------------------------------------------------

/** ¿Se pisan dos rangos de instantes? El fin no cuenta: un turno que termina a las 10 no choca con uno que empieza a las 10. */
export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return Date.parse(aStart) < Date.parse(bEnd) && Date.parse(bStart) < Date.parse(aEnd)
}

/**
 * Parte de un bloqueo que cae en un día de Mendoza: de qué hora a qué hora, o el día entero.
 * Devuelve null si ese día no está bloqueado.
 */
export function blockSpanForDay(startsAt: string, endsAt: string, day: string): { from: string; to: string; allDay: boolean } | null {
  if (!rangesOverlap(startsAt, endsAt, mendozaInstant(day, '00:00'), mendozaInstant(addDays(day, 1), '00:00'))) return null
  const start = mendozaDateTime(startsAt)
  const end = mendozaDateTime(endsAt)
  const from = start.date < day ? '00:00' : start.time
  const to = end.date > day ? '24:00' : end.time
  return { from, to, allDay: from === '00:00' && to === '24:00' }
}

/** "Lunes 4 de enero, de 11:00 a 13:00" · "Lunes 4 de enero, todo el día" · "Del lunes 4 de enero al viernes 8 de enero". */
export function formatBlockRange(startsAt: string, endsAt: string): string {
  const start = mendozaDateTime(startsAt)
  const end = mendozaDateTime(endsAt)
  const wholeDays = start.time === '00:00' && end.time === '00:00'
  const lastDay = wholeDays ? addDays(end.date, -1) : end.date
  if (start.date === lastDay) return `${formatLongDay(start.date)}, ${wholeDays ? 'todo el día' : `de ${start.time} a ${end.time}`}`
  if (wholeDays) return `Del ${formatLongDay(start.date).toLowerCase()} al ${formatLongDay(lastDay).toLowerCase()}`
  return `Del ${formatLongDay(start.date).toLowerCase()} a las ${start.time} al ${formatLongDay(end.date).toLowerCase()} a las ${end.time}`
}

/** Rango del bloqueo en hora de Mendoza. Todo el día: de las 0 del primer día a las 0 del día siguiente al último. */
export interface BlockRange {
  allDay: boolean
  fromDate: string
  fromTime: string
  toDate: string
  toTime: string
}

export function blockInstants(r: BlockRange): { startsAt: string; endsAt: string } {
  return r.allDay
    ? { startsAt: mendozaInstant(r.fromDate, '00:00'), endsAt: mendozaInstant(addDays(r.toDate, 1), '00:00') }
    : { startsAt: mendozaInstant(r.fromDate, r.fromTime), endsAt: mendozaInstant(r.toDate, r.toTime) }
}

/** Solo los turnos Programados o Confirmados se cancelan o reprograman (flujo 06). */
export function canChange(status: string): boolean {
  return status === 'scheduled' || status === 'confirmed'
}

/** "Reunión de equipo · Lunes 4 de enero, de 11:00 a 13:00". */
export function blockDescription(block: { reason: string; starts_at: string; ends_at: string }): string {
  return `${block.reason} · ${formatBlockRange(block.starts_at, block.ends_at)}`
}
