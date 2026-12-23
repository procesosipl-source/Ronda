/**
 * Reglas de los documentos del paciente (flujo 24, ADR 0017). Funciones puras; la base controla los permisos.
 */

/** Tipos de archivo que acepta el bucket. Coincide con storage.buckets y el check de patient_document. */
export const acceptedMimeTypes = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const

/** Tamaño máximo de un archivo: 10 MB. */
export const maxDocumentBytes = 10 * 1024 * 1024

/** Para el atributo accept del campo de archivo. */
export const acceptAttribute = acceptedMimeTypes.join(',')

/** Mensaje si el archivo no se puede subir, o null si está bien. */
export function fileProblem(file: { type: string; size: number } | null): string | null {
  if (file === null) return 'Elegí un archivo o sacá una foto.'
  if (!(acceptedMimeTypes as readonly string[]).includes(file.type)) return 'El archivo tiene que ser un PDF o una imagen (JPG, PNG o WebP).'
  if (file.size === 0) return 'El archivo está vacío.'
  if (file.size > maxDocumentBytes) return 'El archivo pesa más de 10 MB. Probá con una foto más chica o un PDF comprimido.'
  return null
}

/** Mensaje si la fecha del documento no sirve, o null. `today` en AAAA-MM-DD (Mendoza). */
export function documentDateProblem(date: string, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'Cargá la fecha del documento.'
  if (date > today) return 'La fecha del documento no puede ser posterior a hoy.'
  return null
}

/** "1,2 MB" o "350 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString('es-AR')} KB`
}

/** Lo mínimo de un documento que usan estas reglas. */
export interface DocumentLike {
  document_date: string
  created_at: string
  deleted_at: string | null
}

/** Los vigentes primero, por fecha del documento (la más nueva arriba); los anulados al final. */
export function sortDocuments<T extends DocumentLike>(documents: readonly T[]): T[] {
  return [...documents].sort((a, b) => {
    const voidA = a.deleted_at === null ? 0 : 1
    const voidB = b.deleted_at === null ? 0 : 1
    if (voidA !== voidB) return voidA - voidB
    if (a.document_date !== b.document_date) return b.document_date.localeCompare(a.document_date)
    return b.created_at.localeCompare(a.created_at)
  })
}

/** "Hay 3 documentos de la historia clínica que tu rol no puede ver", o null si no hay. */
export function hiddenNotice(count: number): string | null {
  if (count <= 0) return null
  return count === 1
    ? 'Hay 1 documento de la historia clínica que tu rol no puede ver.'
    : `Hay ${count} documentos de la historia clínica que tu rol no puede ver.`
}
