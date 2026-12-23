// Armado de la exportación de la historia clínica (flujo 10, ADR 0019).
// Funciones puras: las usa la Edge Function export-clinical-record y las prueba Vitest.
// Sin APIs de Deno ni del navegador.

import { provinceName } from './provinces.ts'

export interface ExportNote {
  id: string
  session_date: string
  signed_at: string
  body: string
  signed_professional_name: string | null
  signed_discipline_name: string | null
  signed_license_kind: string | null
  signed_license_province: string | null
  signed_license_number: string | null
  content_hash: string | null
  appointment_id: string | null
  group_session_id: string | null
}

export interface ExportAddendum {
  id: string
  clinical_note_id: string
  signed_at: string
  body: string
  signed_professional_name: string | null
  content_hash: string | null
}

export interface ExportDocument {
  id: string
  title: string
  document_date: string
  created_at: string
  mime_type: string
  type_name: string
  uploader_name: string | null
  storage_path: string
}

export type ExportEntry =
  | { kind: 'note'; date: string; note: ExportNote; addenda: ExportAddendum[] }
  | { kind: 'image'; date: string; document: ExportDocument }
  | { kind: 'annex'; date: string; document: ExportDocument; annex: number }

const timeZone = 'America/Argentina/Mendoza'

/** Fecha (AAAA-MM-DD) de un instante, en Mendoza. */
export function mendozaDate(instant: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(instant))
}

/** "23/12/2026 14:05", en Mendoza. */
export function mendozaDateTimeLabel(instant: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(instant))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}`
}

/** "23/12/2026" a partir de "2026-12-23". */
export function dateLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split('-')
  return `${d}/${m}/${y}`
}

/** Imágenes que se pueden poner dentro del PDF. Las WebP van como referencia: el PDF no las admite. */
export function embeddableImage(mime: string): boolean {
  return mime === 'image/jpeg' || mime === 'image/png'
}

/**
 * Orden cronológico de la exportación (flujo 10), del más viejo al más nuevo:
 *   · la evolución, en el día de la sesión y a la hora de la firma, con sus adendas debajo;
 *   · el documento, en la fecha del papel: si se cargó ese mismo día, a la hora de carga;
 *     si no, al principio de ese día.
 * Los PDF cargados se agregan al final como anexos, numerados en el orden en que aparecen.
 */
export function buildExportEntries(notes: readonly ExportNote[], addenda: readonly ExportAddendum[], documents: readonly ExportDocument[]): ExportEntry[] {
  type Keyed = { date: string; at: string; order: number; entry: Omit<ExportEntry, 'annex'> & { annex?: number } }
  const keyed: Keyed[] = []
  for (const note of notes) {
    const own = addenda.filter((a) => a.clinical_note_id === note.id).sort((a, b) => a.signed_at.localeCompare(b.signed_at))
    keyed.push({ date: note.session_date, at: note.signed_at, order: 1, entry: { kind: 'note', date: note.session_date, note, addenda: own } })
  }
  for (const document of documents) {
    const sameDay = mendozaDate(document.created_at) === document.document_date
    keyed.push({
      date: document.document_date,
      at: sameDay ? document.created_at : '',
      order: sameDay ? 1 : 0,
      entry: { kind: embeddableImage(document.mime_type) ? 'image' : 'annex', date: document.document_date, document } as ExportEntry,
    })
  }
  keyed.sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.order !== b.order ? a.order - b.order : a.at.localeCompare(b.at)))

  let annex = 0
  return keyed.map(({ entry }) => {
    if (entry.kind === 'annex') {
      annex += 1
      return { ...(entry as Extract<ExportEntry, { kind: 'annex' }>), annex }
    }
    return entry as ExportEntry
  })
}

/** "MP 1234 (Mendoza)", "MN 5678" o "Sin matrícula", como en la pantalla. */
export function licenseLabel(kind: string | null, province: string | null, number: string | null): string {
  if (kind === null || number === null || number === '') return 'Sin matrícula'
  if (kind === 'national') return `MN ${number}`
  return `MP ${number}${province !== null && province !== '' ? ` (${provinceName(province)})` : ''}`
}

// Caracteres que la fuente estándar del PDF (WinAnsi) puede escribir, además de Latin-1.
const winAnsiExtras = new Set(['€', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', 'Ž', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', 'ž', 'Ÿ'])

/** Reemplaza lo que la fuente del PDF no puede escribir. Las tabulaciones pasan a espacios. */
export function pdfSafeText(text: string): string {
  let result = ''
  for (const ch of text.replace(/\t/g, '    ').replace(/\r\n?/g, '\n')) {
    const code = ch.codePointAt(0) ?? 0
    if (ch === '\n' || (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || winAnsiExtras.has(ch)) result += ch
    else if (ch === '→') result += '->'
    else result += '?'
  }
  return result
}

/**
 * Corta un texto en renglones que entran en `maxWidth`, según `measure` (el ancho de un texto).
 * Respeta los saltos de línea; una palabra más larga que el renglón se corta.
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/ +/)
    let line = ''
    for (let word of words) {
      while (measure(word) > maxWidth && word.length > 1) {
        let cut = word.length - 1
        while (cut > 1 && measure(word.slice(0, cut)) > maxWidth) cut -= 1
        if (line !== '') {
          lines.push(line)
          line = ''
        }
        lines.push(word.slice(0, cut))
        word = word.slice(cut)
      }
      const candidate = line === '' ? word : `${line} ${word}`
      if (measure(candidate) <= maxWidth) line = candidate
      else {
        lines.push(line)
        line = word
      }
    }
    lines.push(line)
  }
  return lines
}
