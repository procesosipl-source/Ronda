/**
 * Reglas del Panel de turnos (flujo 05, docs/pantallas/panel-del-dia.md). Funciones puras: reciben
 * los turnos del día y la hora actual, y devuelven grupos, contadores y el estado de cada profesional.
 */

/** Lo mínimo de un turno que usan estas reglas. */
export interface DayAppointment {
  id: string
  status: string
  starts_at: string
  ends_at: string
  confirmed_at: string | null
  arrived_at: string | null
  started_at: string | null
  professional_id: string
}

/** A partir de cuántos minutos de espera se marca en "Atención". */
export const longWaitMinutes = 15

export function minutesBetween(from: string, now: number): number {
  return Math.max(0, Math.floor((now - Date.parse(from)) / 60000))
}

/** Grupos de la lista, en el orden de la pantalla: dónde está el paciente. */
export type GroupKey = 'in_progress' | 'waiting' | 'upcoming' | 'no_show' | 'attended'

export const groupTitles: Record<GroupKey, string> = {
  in_progress: 'En consulta',
  waiting: 'En sala de espera',
  upcoming: 'Por llegar',
  no_show: 'Ausentes',
  attended: 'Atendidos',
}

export function groupOf(status: string): GroupKey | null {
  if (status === 'in_progress') return 'in_progress'
  if (status === 'waiting') return 'waiting'
  if (status === 'scheduled' || status === 'confirmed') return 'upcoming'
  if (status === 'no_show') return 'no_show'
  if (status === 'attended') return 'attended'
  return null // cancelados y reprogramados no van al panel
}

/** Filtros de la lista: los chips de estado y los contadores de arriba. */
export type Filter = 'all' | 'waiting' | 'upcoming' | 'in_progress' | 'attended' | 'long_wait' | 'unconfirmed'

export function matchesFilter(a: DayAppointment, filter: Filter, now: number): boolean {
  switch (filter) {
    case 'all':
      // "Todos" muestra lo que está pasando y lo que viene; los atendidos se ven con su filtro.
      return groupOf(a.status) !== null && a.status !== 'attended'
    case 'waiting':
      return a.status === 'waiting'
    case 'upcoming':
      return a.status === 'scheduled' || a.status === 'confirmed'
    case 'in_progress':
      return a.status === 'in_progress'
    case 'attended':
      return a.status === 'attended'
    case 'long_wait':
      return a.status === 'waiting' && a.arrived_at !== null && minutesBetween(a.arrived_at, now) >= longWaitMinutes
    case 'unconfirmed':
      return a.status === 'scheduled'
  }
}

export function countBy(list: readonly DayAppointment[], filter: Filter, now: number): number {
  return list.filter((a) => matchesFilter(a, filter, now)).length
}

/** Los turnos del filtro, agrupados y ordenados por hora dentro de cada grupo. */
export function groupAppointments<T extends DayAppointment>(list: readonly T[], filter: Filter, now: number): { key: GroupKey; items: T[] }[] {
  const order: GroupKey[] = ['in_progress', 'waiting', 'upcoming', 'no_show', 'attended']
  const sorted = [...list].filter((a) => matchesFilter(a, filter, now)).sort((x, y) => x.starts_at.localeCompare(y.starts_at))
  return order.map((key) => ({ key, items: sorted.filter((a) => groupOf(a.status) === key) })).filter((g) => g.items.length > 0)
}

/** Etiqueta del estado de la fila (docs/pantallas/panel-del-dia.md, "Ciclo de un turno"). */
export type Tone = 'ok' | 'warn' | 'danger' | 'brand' | 'neutral'

export function statusTag(a: DayAppointment, now: number): { text: string; tone: Tone } {
  switch (a.status) {
    case 'in_progress':
      return { text: `${minutesBetween(a.started_at ?? a.starts_at, now)} min`, tone: 'brand' }
    case 'waiting': {
      const minutes = minutesBetween(a.arrived_at ?? a.starts_at, now)
      return { text: `Espera ${minutes} min`, tone: minutes >= longWaitMinutes ? 'warn' : 'neutral' }
    }
    case 'attended':
      return { text: 'Atendido', tone: 'neutral' }
    case 'no_show':
      return { text: 'Ausente', tone: 'danger' }
    default: {
      if (Date.parse(a.starts_at) < now) return { text: `Demora ${minutesBetween(a.starts_at, now)} min`, tone: 'warn' }
      return a.status === 'confirmed' ? { text: 'Confirmó', tone: 'ok' } : { text: 'Sin confirmar', tone: 'warn' }
    }
  }
}

/** Acción principal de la fila: un solo botón, según el estado. */
export type RowAction = 'arrive' | 'start' | 'finish' | null

export function rowAction(status: string): RowAction {
  if (status === 'scheduled' || status === 'confirmed') return 'arrive'
  if (status === 'waiting') return 'start'
  if (status === 'in_progress') return 'finish'
  return null
}

/** Turnos que ya terminaron y nadie marcó: el paciente no vino o falta marcar la llegada. */
export function pendingNoShows(list: readonly DayAppointment[], now: number): number {
  return list.filter((a) => (a.status === 'scheduled' || a.status === 'confirmed') && Date.parse(a.ends_at) < now).length
}

/** "Profesionales hoy": qué está haciendo cada uno y cuántos turnos atendió. */
export interface ProfessionalToday {
  professionalId: string
  state: { text: string; tone: Tone }
  attended: number
  total: number
}

export function professionalsToday(list: readonly DayAppointment[], now: number, timeOf: (instant: string) => string): ProfessionalToday[] {
  const byProfessional = new Map<string, DayAppointment[]>()
  for (const a of list) {
    if (groupOf(a.status) === null) continue
    byProfessional.set(a.professional_id, [...(byProfessional.get(a.professional_id) ?? []), a])
  }
  return [...byProfessional.entries()].map(([professionalId, items]) => {
    const next = items
      .filter((a) => (a.status === 'scheduled' || a.status === 'confirmed') && Date.parse(a.starts_at) >= now)
      .sort((x, y) => x.starts_at.localeCompare(y.starts_at))[0]
    const state: ProfessionalToday['state'] = items.some((a) => a.status === 'in_progress')
      ? { text: 'En consulta', tone: 'brand' }
      : items.some((a) => a.status === 'waiting')
        ? { text: 'Le esperan', tone: 'warn' }
        : next !== undefined
          ? { text: `Libre hasta ${timeOf(next.starts_at)}`, tone: 'neutral' }
          : { text: 'Sin más turnos', tone: 'neutral' }
    return { professionalId, state, attended: items.filter((a) => a.status === 'attended').length, total: items.length }
  })
}

/** El último paso que se puede deshacer, para el botón "Deshacer…". */
export function undoLabel(status: string): string | null {
  switch (status) {
    case 'confirmed':
      return 'Deshacer la confirmación'
    case 'waiting':
      return 'Deshacer la llegada'
    case 'in_progress':
      return 'Deshacer el "hacer pasar"'
    case 'no_show':
      return 'Deshacer el ausente'
    default:
      return null
  }
}

/** Medios de confirmación (flujo 05). WhatsApp llega en la etapa 8.1: la confirmación la carga solo. */
export const confirmationChannels = [
  { value: 'phone', label: 'Por teléfono' },
  { value: 'front_desk', label: 'En el mostrador' },
] as const

// ---------------------------------------------------------------------------
// Sala de espera en el celular (semana 14)
// ---------------------------------------------------------------------------

/** Sin acentos, sin puntos y en minúscula: "Núñez" = "nunez", "30.111.222" = "30111222". */
function plain(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\s-]/g, '')
    .toLowerCase()
}

/** ¿El paciente coincide con lo que se escribió en el buscador? Nombre, nombre elegido, apellido o documento. */
export function matchesSearch(
  patient: { first_name: string; last_name: string; chosen_name: string | null; document_number: string } | null,
  text: string,
): boolean {
  const query = plain(text)
  if (query === '') return true
  if (patient === null) return false
  const fields = [patient.first_name, patient.last_name, patient.chosen_name ?? '', patient.document_number]
  const full = plain(`${patient.chosen_name ?? patient.first_name}${patient.last_name}`)
  return fields.some((f) => plain(f).includes(query)) || full.includes(query)
}

// ---------------------------------------------------------------------------
// Mi día (semana 14)
// ---------------------------------------------------------------------------

/** Las partes de "Mi día": quién está en consulta, quién sigue y el resto, en orden de hora. */
export function myDayParts<T extends DayAppointment>(list: readonly T[]): { current: T | null; next: T | null; later: T[]; attended: number } {
  const sorted = [...list].sort((x, y) => x.starts_at.localeCompare(y.starts_at))
  const current = sorted.find((a) => a.status === 'in_progress') ?? null
  // Sigue quien ya espera; si nadie espera, el próximo turno por llegar.
  const next = sorted.find((a) => a.status === 'waiting') ?? sorted.find((a) => a.status === 'scheduled' || a.status === 'confirmed') ?? null
  const later = sorted.filter((a) => a !== current && a !== next && ['waiting', 'scheduled', 'confirmed'].includes(a.status))
  return { current, next, later, attended: sorted.filter((a) => a.status === 'attended').length }
}
