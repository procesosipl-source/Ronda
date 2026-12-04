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
