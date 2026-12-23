import { describe, expect, it } from 'vitest'
import { buildExportEntries, licenseLabel, pdfSafeText, wrapText, type ExportDocument, type ExportNote } from './recordExport'

const note = (id: string, session_date: string, signed_at: string): ExportNote => ({
  id,
  session_date,
  signed_at,
  body: 'Texto',
  signed_professional_name: 'Ana Ficticia',
  signed_discipline_name: 'Psicología',
  signed_license_kind: 'provincial',
  signed_license_province: 'AR-M',
  signed_license_number: '1234',
  content_hash: 'abc',
  appointment_id: null,
  group_session_id: null,
})

const doc = (id: string, document_date: string, created_at: string, mime_type = 'image/jpeg'): ExportDocument => ({
  id,
  title: id,
  document_date,
  created_at,
  mime_type,
  type_name: 'Estudio',
  uploader_name: 'Ana',
  storage_path: `x/y/${id}`,
})

const ids = (entries: ReturnType<typeof buildExportEntries>) => entries.map((e) => (e.kind === 'note' ? e.note.id : e.document.id))

describe('buildExportEntries', () => {
  it('ordena del más viejo al más nuevo, con la evolución en el día de la sesión', () => {
    const entries = buildExportEntries([note('n2', '2027-02-12', '2027-02-13T12:00:00Z'), note('n1', '2027-02-10', '2027-02-10T15:00:00Z')], [], [])
    expect(ids(entries)).toEqual(['n1', 'n2'])
  })

  it('un documento de otra fecha va al principio de su día; uno cargado ese día, a la hora de carga', () => {
    const notes = [note('n1', '2027-02-10', '2027-02-10T15:00:00Z')]
    const docs = [
      doc('escaneado-despues', '2027-02-10', '2027-02-14T12:00:00Z'),
      doc('mismo-dia', '2027-02-10', '2027-02-10T18:00:00Z'),
    ]
    expect(ids(buildExportEntries(notes, [], docs))).toEqual(['escaneado-despues', 'n1', 'mismo-dia'])
  })

  it('pone las imágenes adentro y numera los PDF como anexos en orden de aparición', () => {
    const entries = buildExportEntries([], [], [
      doc('pdf2', '2027-03-01', '2027-03-01T12:00:00Z', 'application/pdf'),
      doc('foto', '2027-02-01', '2027-02-01T12:00:00Z'),
      doc('pdf1', '2027-02-15', '2027-02-15T12:00:00Z', 'application/pdf'),
      doc('webp', '2027-02-20', '2027-02-20T12:00:00Z', 'image/webp'),
    ])
    expect(entries.map((e) => [e.kind, e.kind === 'annex' ? e.annex : null])).toEqual([
      ['image', null],
      ['annex', 1],
      ['annex', 2],
      ['annex', 3],
    ])
  })

  it('deja las adendas debajo de su evolución, en el orden en que se firmaron', () => {
    const [entry] = buildExportEntries(
      [note('n1', '2027-02-10', '2027-02-10T15:00:00Z')],
      [
        { id: 'a2', clinical_note_id: 'n1', signed_at: '2027-02-12T10:00:00Z', body: 'b', signed_professional_name: null, content_hash: null },
        { id: 'a1', clinical_note_id: 'n1', signed_at: '2027-02-11T10:00:00Z', body: 'a', signed_professional_name: null, content_hash: null },
      ],
      [],
    )
    expect(entry?.kind === 'note' ? entry.addenda.map((a) => a.id) : []).toEqual(['a1', 'a2'])
  })
})

describe('pdfSafeText', () => {
  it('conserva los acentos y la ñ y reemplaza lo que la fuente no escribe', () => {
    expect(pdfSafeText('Niño ansioso → mejora 😊')).toBe('Niño ansioso -> mejora ?')
    expect(pdfSafeText('a\tb\r\nc')).toBe('a    b\nc')
  })
})

describe('wrapText', () => {
  const measure = (s: string) => s.length
  it('corta por palabras y respeta los saltos de línea', () => {
    expect(wrapText('uno dos tres cuatro\ncinco', 9, measure)).toEqual(['uno dos', 'tres', 'cuatro', 'cinco'])
  })
  it('corta una palabra más larga que el renglón', () => {
    expect(wrapText('abcdefghij', 4, measure)).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('licenseLabel', () => {
  it('arma la matrícula', () => {
    expect(licenseLabel('provincial', 'AR-M', '1234')).toBe('MP 1234 (Mendoza)')
    expect(licenseLabel('national', null, '5678')).toBe('MN 5678')
    expect(licenseLabel(null, null, null)).toBe('Sin matrícula')
  })
})
