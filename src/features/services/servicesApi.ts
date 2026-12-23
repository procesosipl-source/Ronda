import { supabase } from '../../lib/supabase'

export class ServiceError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

function toError(error: { code?: string; message: string }, fallback: string): ServiceError {
  if (error.code === 'P0001') return new ServiceError(error.message)
  if (error.code === '23P01') return new ServiceError('Ya hay un precio cargado para esas fechas.')
  return new ServiceError(`${fallback} ${connectionError}`)
}

/** Prestaciones vigentes de la institución. */
export async function listServices(institutionId: string) {
  const { data, error } = await supabase
    .from('service')
    .select('id, code, name, unit')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('name')
  if (error !== null) throw new ServiceError(`No pudimos cargar las prestaciones. ${connectionError}`)
  return data
}
export type Service = Awaited<ReturnType<typeof listServices>>[number]

export async function saveService(institutionId: string, v: { name: string; unit: string; code: string; serviceId?: string | undefined }) {
  const { data, error } = await supabase.rpc('save_service', {
    p_institution_id: institutionId,
    p_name: v.name,
    p_unit: v.unit,
    p_code: v.code,
    p_service_id: v.serviceId,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar la prestación.')
  if (data === null) throw new ServiceError('Las prestaciones las mantienen Dirección y Administración.')
}

export async function deactivateService(institutionId: string, serviceId: string) {
  const { data, error } = await supabase.rpc('deactivate_service', { p_institution_id: institutionId, p_service_id: serviceId })
  if (error !== null) throw toError(error, 'No pudimos dar de baja la prestación.')
  if (!data) throw new ServiceError('Las prestaciones las mantienen Dirección y Administración.')
}

/** Tarifario de una obra social: todos los precios, con su vigencia. */
export async function listPrices(institutionId: string, payerId: string) {
  const { data, error } = await supabase
    .from('price_list_item')
    .select('id, service_id, amount, valid_from, valid_to, created_at, creator:user_profile!price_list_item_created_by_fkey(full_name)')
    .eq('institution_id', institutionId)
    .eq('payer_id', payerId)
    .order('valid_from', { ascending: false })
  if (error !== null) throw new ServiceError(`No pudimos cargar el tarifario. ${connectionError}`)
  return data
}
export type Price = Awaited<ReturnType<typeof listPrices>>[number]

/** Carga un precio desde una fecha: el servidor cierra el anterior el día antes. */
export async function setPrice(institutionId: string, v: { serviceId: string; payerId: string; amount: number; validFrom: string }) {
  const { data, error } = await supabase.rpc('set_price', {
    p_institution_id: institutionId,
    p_service_id: v.serviceId,
    p_payer_id: v.payerId,
    p_amount: v.amount,
    p_valid_from: v.validFrom,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar el precio.')
  if (data === null) throw new ServiceError('El tarifario lo mantienen Dirección y Administración.')
}
