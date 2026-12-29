import { supabase } from '../../lib/supabase'
import type { BillingPreview } from './billingRules'

export class BillingError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'
const noPermission = 'La prefacturación es para Dirección y Administración.'

function toError(error: { code?: string; message: string }, fallback: string): BillingError {
  if (error.code === 'P0001' || error.code === '42501') return new BillingError(error.message)
  return new BillingError(`${fallback} ${connectionError}`)
}

export async function getBillingPreview(institutionId: string, period: string): Promise<BillingPreview> {
  const { data, error } = await supabase.rpc('billing_preview', { p_institution_id: institutionId, p_period: period })
  if (error !== null) throw toError(error, 'No pudimos calcular la prefacturación.')
  if (data === null) throw new BillingError(noPermission)
  return data as unknown as BillingPreview
}

/** Deja la exportación en la auditoría antes de bajar el archivo. */
export async function recordExport(institutionId: string, period: string, payerId: string | null) {
  const { data, error } = await supabase.rpc('record_billing_export', {
    p_institution_id: institutionId,
    p_period: period,
    p_payer_id: payerId ?? undefined,
  })
  if (error !== null) throw toError(error, 'No pudimos exportar.')
  if (!data) throw new BillingError(noPermission)
}

export async function closePeriod(institutionId: string, period: string) {
  const { data, error } = await supabase.rpc('close_billing_period', { p_institution_id: institutionId, p_period: period })
  if (error !== null) throw toError(error, 'No pudimos cerrar el período.')
  if (data === null) throw new BillingError(noPermission)
  return data as { patients: number; total: number; submittedAuthorizations: number }
}

export async function reopenPeriod(institutionId: string, period: string, reason: string) {
  const { data, error } = await supabase.rpc('reopen_billing_period', { p_institution_id: institutionId, p_period: period, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos reabrir el período.')
  if (!data) throw new BillingError('Un período lo reabre solo Dirección.')
}

/** Baja un texto como archivo, sin dependencias. */
export function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
