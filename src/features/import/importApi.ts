import { supabase } from '../../lib/supabase'
import type { ImportKind, ImportReport } from './importRules'

export class ImportError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'

/** Corre el importador. apply=false: solo el reporte. apply=true: carga si no hay conflictos (todo o nada). */
export async function runImport(institutionId: string, kind: ImportKind, fileName: string, rows: Record<string, string>[], apply: boolean): Promise<ImportReport> {
  const args = { p_institution_id: institutionId, p_file_name: fileName, p_rows: rows, p_apply: apply }
  const { data, error } = kind === 'patients' ? await supabase.rpc('import_patients', args) : await supabase.rpc('import_authorizations', args)
  if (error !== null) {
    if (error.code === 'P0001') throw new ImportError(error.message)
    throw new ImportError(`No pudimos correr el importador. ${connectionError}`)
  }
  if (data === null) throw new ImportError('El importador lo corre Dirección.')
  return data as unknown as ImportReport
}

export async function saveMapping(institutionId: string, kind: 'payer' | 'status', sourceText: string, targetId: string) {
  const { data, error } = await supabase.rpc('save_import_mapping', { p_institution_id: institutionId, p_kind: kind, p_source_text: sourceText, p_target_id: targetId })
  if (error !== null) throw new ImportError(error.code === 'P0001' ? error.message : `No pudimos guardar el mapeo. ${connectionError}`)
  if (!data) throw new ImportError('Los mapeos los cambia Dirección.')
}
