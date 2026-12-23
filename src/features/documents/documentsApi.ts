import { supabase } from '../../lib/supabase'

export class DocumentError extends Error {}

const connectionError = 'Revisá tu conexión y volvé a intentar.'
const bucket = 'patient-documents'

function toError(error: { code?: string; message: string }, fallback: string): DocumentError {
  if (error.code === 'P0001') return new DocumentError(error.message)
  return new DocumentError(`${fallback} ${connectionError}`)
}

/** Tipos de documento vigentes de la institución, en su orden. */
export async function listDocumentTypes(institutionId: string) {
  const { data, error } = await supabase
    .from('document_type')
    .select('id, name, is_clinical_record, sort_order')
    .eq('institution_id', institutionId)
    .is('deleted_at', null)
    .order('sort_order')
    .order('name')
  if (error !== null) throw new DocumentError(`No pudimos cargar los tipos de documento. ${connectionError}`)
  return data
}
export type DocumentType = Awaited<ReturnType<typeof listDocumentTypes>>[number]

const documentColumns =
  'id, patient_id, title, document_date, original_name, mime_type, size_bytes, created_at, created_by, deleted_at, void_reason, document_type:document_type(name, is_clinical_record), uploader:user_profile!patient_document_created_by_profile_fkey(full_name), voider:user_profile!patient_document_deleted_by_profile_fkey(full_name)'

/** Documentos del paciente que la persona puede ver (la base decide cuáles), incluidos los anulados. */
export async function listPatientDocuments(institutionId: string, patientId: string) {
  const { data, error } = await supabase
    .from('patient_document')
    .select(documentColumns)
    .eq('institution_id', institutionId)
    .eq('patient_id', patientId)
    .order('document_date', { ascending: false })
    .limit(300)
  if (error !== null) throw new DocumentError(`No pudimos cargar los documentos. ${connectionError}`)
  return data
}
export type PatientDocument = Awaited<ReturnType<typeof listPatientDocuments>>[number]

/** Cuántos documentos de la HC del paciente no puede ver la persona. */
export async function hiddenClinicalDocumentCount(institutionId: string, patientId: string): Promise<number> {
  const { data, error } = await supabase.rpc('hidden_clinical_document_count', { p_institution_id: institutionId, p_patient_id: patientId })
  if (error !== null) return 0
  return data
}

/**
 * Sube el archivo al almacenamiento privado y después lo registra en la base, que controla el permiso según el tipo.
 * Si la base lo rechaza, el archivo queda sin registrar y nadie lo puede abrir.
 */
export async function uploadDocument(
  institutionId: string,
  v: { patientId: string; file: File; documentTypeId: string; documentDate: string; title: string },
): Promise<void> {
  const documentId = crypto.randomUUID()
  const path = `${institutionId}/${v.patientId}/${documentId}`
  const upload = await supabase.storage.from(bucket).upload(path, v.file, { contentType: v.file.type, upsert: false })
  if (upload.error !== null) throw new DocumentError(`No pudimos subir el archivo. ${connectionError}`)

  const { data, error } = await supabase.rpc('register_patient_document', {
    p_institution_id: institutionId,
    p_patient_id: v.patientId,
    p_document_id: documentId,
    p_document_type_id: v.documentTypeId,
    p_document_date: v.documentDate,
    p_original_name: v.file.name,
    p_title: v.title,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar el documento.')
  if (!data) throw new DocumentError('Tu rol no puede subir documentos de ese tipo a este paciente.')
}

/**
 * Abre un documento: la base controla el permiso, lo registra si es de la HC y da un pase de dos minutos;
 * con ese pase se firma un enlace que vence en dos minutos.
 */
export async function openDocument(institutionId: string, documentId: string): Promise<string> {
  const { data, error } = await supabase.rpc('open_patient_document', { p_institution_id: institutionId, p_document_id: documentId })
  if (error !== null) throw new DocumentError(`No pudimos abrir el documento. ${connectionError}`)
  if (data === null) throw new DocumentError('No podés abrir este documento. El intento quedó registrado en la auditoría.')
  const signed = await supabase.storage.from(bucket).createSignedUrl(data, 120)
  if (signed.error !== null) throw new DocumentError(`No pudimos abrir el documento. ${connectionError}`)
  return signed.data.signedUrl
}

/** Anula un documento con motivo. El archivo y el registro se conservan. */
export async function voidDocument(institutionId: string, documentId: string, reason: string) {
  const { data, error } = await supabase.rpc('void_patient_document', { p_institution_id: institutionId, p_document_id: documentId, p_reason: reason })
  if (error !== null) throw toError(error, 'No pudimos anular el documento.')
  if (!data) throw new DocumentError('Anulan un documento quien lo subió y Dirección.')
}

/** Crea o cambia un tipo de documento (solo Dirección). */
export async function saveDocumentType(institutionId: string, v: { name: string; isClinicalRecord: boolean; typeId?: string | undefined }) {
  const { data, error } = await supabase.rpc('save_document_type', {
    p_institution_id: institutionId,
    p_name: v.name,
    p_is_clinical_record: v.isClinicalRecord,
    p_type_id: v.typeId,
  })
  if (error !== null) throw toError(error, 'No pudimos guardar el tipo de documento.')
  if (data === null) throw new DocumentError('Solo Dirección configura los tipos de documento.')
}

/** Da de baja un tipo de documento (solo Dirección). Los documentos cargados no cambian. */
export async function deactivateDocumentType(institutionId: string, typeId: string) {
  const { data, error } = await supabase.rpc('deactivate_document_type', { p_institution_id: institutionId, p_type_id: typeId })
  if (error !== null) throw toError(error, 'No pudimos dar de baja el tipo de documento.')
  if (!data) throw new DocumentError('Solo Dirección configura los tipos de documento.')
}

/**
 * Abre el documento en otra pestaña. La pestaña se abre en el mismo toque, para que el navegador no la bloquee,
 * y el enlace firmado llega después. Si algo falla, la cierra y devuelve el error.
 */
export async function openDocumentInNewTab(institutionId: string, documentId: string): Promise<void> {
  const tab = window.open('', '_blank')
  try {
    const url = await openDocument(institutionId, documentId)
    if (tab !== null) tab.location.replace(url)
    else window.location.assign(url)
  } catch (error) {
    tab?.close()
    throw error
  }
}
