import { supabase } from '../../lib/supabase'
import { addDays, blockInstants, mendozaInstant, type BlockRange } from './agendaRules'

/** Roles que cargan feriados y cierran sedes (decidido el 04/12/2026). Coincide con private.can_manage_agenda. */
export const agendaManagerRoles = ['director', 'coordinator', 'administration', 'reception']

const saveError = 'No pudimos guardar el cambio. Revisá tu conexión y volvé a intentar.'

export class BlockError extends Error {}

function toError(error: { code?: string; message: string }): BlockError {
  if (error.code === 'P0001') return new BlockError(error.message)
  if (error.code === '42501') return new BlockError('No tenés permiso para hacer esto en esta institución.')
  return new BlockError(saveError)
}

/** Turno que queda adentro de un bloqueo o de un feriado nuevo: alguien decide qué hacer con él. */
export interface AffectedAppointment {
  appointment_id: string
  starts_at: string
  patient: string
  professional: string
}

// ---------------------------------------------------------------------------
// Feriados
// ---------------------------------------------------------------------------

/** Feriados de la institución entre dos días (inclusive). */
export async function listHolidays(institutionId: string, from: string, to: string) {
  const { data, error } = await supabase
    .from('holiday')
    .select('id, holiday_date, name, origin, note')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .gte('holiday_date', from)
    .lte('holiday_date', to)
    .order('holiday_date')
  if (error !== null) throw new BlockError('No pudimos cargar los feriados. Revisá tu conexión y volvé a intentar.')
  return data
}
export type Holiday = Awaited<ReturnType<typeof listHolidays>>[number]

export async function addHoliday(institutionId: string, date: string, name: string): Promise<AffectedAppointment[]> {
  const { data, error } = await supabase.rpc('add_holiday', { p_institution_id: institutionId, p_date: date, p_name: name.trim() })
  if (error !== null) throw toError(error)
  if (data === null) throw new BlockError('No tenés permiso para cargar feriados.')
  return (data as unknown as { affected: AffectedAppointment[] }).affected
}

export async function removeHoliday(institutionId: string, holidayId: string) {
  const { data, error } = await supabase.rpc('remove_holiday', { p_institution_id: institutionId, p_holiday_id: holidayId })
  if (error !== null) throw toError(error)
  if (!data) throw new BlockError('No tenés permiso para quitar feriados.')
}

// ---------------------------------------------------------------------------
// Bloqueos
// ---------------------------------------------------------------------------

/** Bloqueos que tocan el rango de días (inclusive): los del profesional y los de cualquier sede. */
export async function listBlocks(institutionId: string, filter: { professionalId?: string; sitesOnly?: boolean }, from: string, to: string) {
  let query = supabase
    .from('agenda_block')
    .select('id, professional_id, site_id, starts_at, ends_at, reason, site:site(name)')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .lt('starts_at', mendozaInstant(addDays(to, 1), '00:00'))
    .gt('ends_at', mendozaInstant(from, '00:00'))
    .order('starts_at')
  if (filter.sitesOnly === true) query = query.not('site_id', 'is', null)
  else if (filter.professionalId !== undefined) query = query.or(`professional_id.eq.${filter.professionalId},site_id.not.is.null`)
  const { data, error } = await query
  if (error !== null) throw new BlockError('No pudimos cargar los bloqueos. Revisá tu conexión y volvé a intentar.')
  return data
}
export type AgendaBlock = Awaited<ReturnType<typeof listBlocks>>[number]

export async function createBlock(
  institutionId: string,
  target: { professionalId: string } | { siteId: string },
  range: BlockRange,
  reason: string,
): Promise<AffectedAppointment[]> {
  const { startsAt, endsAt } = blockInstants(range)
  const { data, error } = await supabase.rpc('create_agenda_block', {
    p_institution_id: institutionId,
    p_professional_id: 'professionalId' in target ? target.professionalId : undefined,
    p_site_id: 'siteId' in target ? target.siteId : undefined,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_reason: reason.trim(),
  })
  if (error !== null) throw toError(error)
  if (data === null) throw new BlockError('No tenés permiso para bloquear esta agenda.')
  return (data as unknown as { affected: AffectedAppointment[] }).affected
}

export async function removeBlock(institutionId: string, blockId: string) {
  const { data, error } = await supabase.rpc('remove_agenda_block', { p_institution_id: institutionId, p_block_id: blockId })
  if (error !== null) throw toError(error)
  if (!data) throw new BlockError('No tenés permiso para quitar este bloqueo.')
}
