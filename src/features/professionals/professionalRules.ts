/**
 * Reglas y textos de profesionales, horarios y equipo tratante (flujos 03 y 21).
 * Las listas cerradas coinciden con los checks de la base.
 */

/** Matrícula: Nacional (MN) o Provincial (MP). */
export const licenseKinds = ['national', 'provincial'] as const
export type LicenseKind = (typeof licenseKinds)[number]

export const licenseKindLabels: Record<LicenseKind, string> = {
  national: 'Nacional (MN)',
  provincial: 'Provincial (MP)',
}

/** Provincias, con su código ISO 3166-2:AR, en orden alfabético. */
export const provinces = [
  ['AR-B', 'Buenos Aires'],
  ['AR-K', 'Catamarca'],
  ['AR-H', 'Chaco'],
  ['AR-U', 'Chubut'],
  ['AR-C', 'Ciudad de Buenos Aires'],
  ['AR-X', 'Córdoba'],
  ['AR-W', 'Corrientes'],
  ['AR-E', 'Entre Ríos'],
  ['AR-P', 'Formosa'],
  ['AR-Y', 'Jujuy'],
  ['AR-L', 'La Pampa'],
  ['AR-F', 'La Rioja'],
  ['AR-M', 'Mendoza'],
  ['AR-N', 'Misiones'],
  ['AR-Q', 'Neuquén'],
  ['AR-R', 'Río Negro'],
  ['AR-A', 'Salta'],
  ['AR-J', 'San Juan'],
  ['AR-D', 'San Luis'],
  ['AR-Z', 'Santa Cruz'],
  ['AR-S', 'Santa Fe'],
  ['AR-G', 'Santiago del Estero'],
  ['AR-V', 'Tierra del Fuego'],
  ['AR-T', 'Tucumán'],
] as const

export function provinceName(code: string): string {
  return provinces.find(([c]) => c === code)?.[1] ?? code
}

interface Licensed {
  license_kind: string | null
  license_province: string | null
  license_number: string | null
}

/** "MN 98765", "MP 1234 (Mendoza)" o "Sin matrícula". */
export function formatLicense(p: Licensed): string {
  if (p.license_kind === null || p.license_number === null) return 'Sin matrícula'
  if (p.license_kind === 'national') return `MN ${p.license_number}`
  return `MP ${p.license_number}${p.license_province !== null ? ` (${provinceName(p.license_province)})` : ''}`
}

/** "Funes, Laura" para listas; "Laura Funes" para el resto. */
export function professionalListName(p: { first_name: string; last_name: string }): string {
  return `${p.last_name}, ${p.first_name}`
}
export function professionalName(p: { first_name: string; last_name: string }): string {
  return `${p.first_name} ${p.last_name}`
}

/** Color de la disciplina (docs/diseno.md). Las disciplinas que agrega la institución van en gris. */
const disciplineColorClasses: Record<string, string> = {
  psychology: 'bg-discipline-psychology',
  psychiatry: 'bg-discipline-psychiatry',
  social_work: 'bg-discipline-social-work',
  nursing: 'bg-discipline-nursing',
  nutrition: 'bg-discipline-nutrition',
}
export function disciplineColorClass(code: string | null | undefined): string {
  return (code !== null && code !== undefined && disciplineColorClasses[code]) || 'bg-ink-3'
}

// ---------------------------------------------------------------------------
// Horarios. Días ISO, como en la base: 1 = lunes … 7 = domingo.
// ---------------------------------------------------------------------------
export const weekdays = [1, 2, 3, 4, 5, 6, 7] as const

export const weekdayNames: Record<number, string> = { 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado', 7: 'Domingo' }
export const weekdayShort: Record<number, string> = { 1: 'Lun', 2: 'Mar', 3: 'Mié', 4: 'Jue', 5: 'Vie', 6: 'Sáb', 7: 'Dom' }

/** "09:00" a partir de "09:00:00". */
export function shortTime(value: string): string {
  return value.slice(0, 5)
}

/**
 * Días juntos de forma legible: [1,2,3,4,5] → "Lun a Vie"; [1,3,5] → "Lun, Mié y Vie";
 * [1,2,3,5] → "Lun a Mié y Vie". Tres o más días seguidos se escriben como tramo.
 */
export function formatWeekdays(days: readonly number[]): string {
  const sorted = [...new Set(days)].sort((a, b) => a - b)
  const parts: string[] = []
  let i = 0
  while (i < sorted.length) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === (sorted[j] as number) + 1) j++
    const run = sorted.slice(i, j + 1)
    if (run.length >= 3) parts.push(`${weekdayShort[run[0] as number]} a ${weekdayShort[run[run.length - 1] as number]}`)
    else parts.push(...run.map((d) => weekdayShort[d] as string))
    i = j + 1
  }
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`
}

export interface ScheduleRow {
  weekday: number
  start_time: string
  end_time: string
  site: { name: string } | null
}

/**
 * Resume los horarios: junta los días que comparten franja y sede.
 * "Lun a Vie · 09:00 a 13:00 · Sede Centro". Ordenado por el primer día y la hora.
 */
export function summarizeSchedule(rows: readonly ScheduleRow[]): string[] {
  const groups = new Map<string, { days: number[]; start: string; end: string; site: string }>()
  for (const row of rows) {
    const site = row.site?.name ?? ''
    const key = `${row.start_time}|${row.end_time}|${site}`
    const group = groups.get(key) ?? { days: [], start: row.start_time, end: row.end_time, site }
    group.days.push(row.weekday)
    groups.set(key, group)
  }
  return [...groups.values()]
    .sort((a, b) => Math.min(...a.days) - Math.min(...b.days) || a.start.localeCompare(b.start))
    .map((g) => `${formatWeekdays(g.days)} · ${shortTime(g.start)} a ${shortTime(g.end)}${g.site !== '' ? ` · ${g.site}` : ''}`)
}

// ---------------------------------------------------------------------------
// Equipo tratante (flujo 03)
// ---------------------------------------------------------------------------
export const teamRoles = ['lead', 'treating', 'consultant'] as const
export type TeamRole = (typeof teamRoles)[number]

export const teamRoleLabels: Record<TeamRole, string> = {
  lead: 'Profesional a cargo',
  treating: 'Tratante',
  consultant: 'Interconsulta',
}
export const teamRoleHelp: Record<TeamRole, string> = {
  lead: 'Conduce el tratamiento. Hay uno solo.',
  treating: 'Atiende regularmente.',
  consultant: 'Interviene puntualmente.',
}

export function teamRoleLabel(value: string): string {
  return (teamRoles as readonly string[]).includes(value) ? teamRoleLabels[value as TeamRole] : value
}

/** Orden en la ficha: primero quien está a cargo. */
export function teamRoleOrder(value: string): number {
  const index = (teamRoles as readonly string[]).indexOf(value)
  return index === -1 ? teamRoles.length : index
}
