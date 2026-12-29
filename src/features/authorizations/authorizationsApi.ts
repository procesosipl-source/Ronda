import { supabase } from '../../lib/supabase'
import type { Board } from './authorizationRules'

export class AuthorizationError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'
const noPermission = 'Las autorizaciones las manejan Dirección y Administración.'

function toError(error: { code?: string; message: string }, fallback: string): AuthorizationError {
  if (error.code === 'P0001') return new AuthorizationError(error.message)
  if (error.code === '23514' || error.code === '42501') return new AuthorizationError(error.message)
  return new AuthorizationError(`${fallback} ${connectionError}`)
}

export async function getBoard(institutionId: string, period: string): Promise<Board> {
  const { data, error } = await supabase.rpc('authorization_board', { p_institution_id: institutionId, p_period: period })
  if (error !== null) throw toError(error, 'No pudimos cargar las autorizaciones.')
  if (data === null) throw new AuthorizationError(noPermission)
  return data as unknown as Board
}

export async function requestAuthorization(institutionId: string, patientId: string, period: string) {
  const { data, error } = await supabase.rpc('request_authorization', { p_institution_id: institutionId, p_patient_id: patientId, p_period: period })
  if (error !== null) throw toError(error, 'No pudimos registrar el pedido.')
  if (data === null) throw new AuthorizationError(noPermission)
}

export async function respondAuthorization(
  institutionId: string,
  authorizationId: string,
  v: { approved: boolean; quantity?: number; expiresOn?: string; payerReference?: string; reason?: string },
) {
  const { data, error } = await supabase.rpc('respond_authorization', {
    p_institution_id: institutionId,
    p_authorization_id: authorizationId,
    p_approved: v.approved,
    p_quantity: v.quantity,
    p_expires_on: v.expiresOn,
    p_payer_reference: v.payerReference,
    p_reason: v.reason,
  })
  if (error !== null) throw toError(error, 'No pudimos registrar la respuesta.')
  if (!data) throw new AuthorizationError(noPermission)
}

export async function rerequestAuthorization(institutionId: string, authorizationId: string, reason: string) {
  const { data, error } = await supabase.rpc('rerequest_authorization', { p_institution_id: institutionId, p_authorization_id: authorizationId, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos volver a pedirla.')
  if (!data) throw new AuthorizationError(noPermission)
}

export async function registerPayment(institutionId: string, authorizationId: string, paidOn: string, amount: number | null) {
  const { data, error } = await supabase.rpc('register_authorization_payment', {
    p_institution_id: institutionId,
    p_authorization_id: authorizationId,
    p_paid_on: paidOn,
    p_amount: amount ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos registrar el cobro.')
  if (!data) throw new AuthorizationError(noPermission)
}

export async function authorizationHistory(institutionId: string, authorizationId: string) {
  const { data, error } = await supabase
    .from('payer_authorization_history')
    .select('id, from_status, to_status, reason, changed_at, changer:user_profile!payer_authorization_history_changed_by_fkey(full_name)')
    .eq('institution_id', institutionId)
    .eq('authorization_id', authorizationId)
    .order('changed_at')
  if (error !== null) throw new AuthorizationError(`No pudimos cargar el historial. ${connectionError}`)
  return data
}

export interface AuthorizationAlerts {
  expiringSoon: number
  exceeded: number
  awaiting: number
}

/** Avisos para el Panel de turnos. null: quien mira no maneja autorizaciones. */
export async function authorizationAlerts(institutionId: string): Promise<AuthorizationAlerts | null> {
  const { data, error } = await supabase.rpc('authorization_alerts', { p_institution_id: institutionId })
  if (error !== null) throw new AuthorizationError(`No pudimos cargar los avisos. ${connectionError}`)
  return data as AuthorizationAlerts | null
}
