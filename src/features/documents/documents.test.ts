import { describe, expect, it } from 'vitest'
import { documentDateProblem, fileProblem, formatBytes, hiddenNotice, maxDocumentBytes, sortDocuments } from './documentRules'

describe('fileProblem', () => {
  it('acepta PDF e imágenes de hasta 10 MB', () => {
    expect(fileProblem({ type: 'application/pdf', size: 1000 })).toBeNull()
    expect(fileProblem({ type: 'image/jpeg', size: maxDocumentBytes })).toBeNull()
  })

  it('rechaza otros tipos, archivos vacíos y los de más de 10 MB', () => {
    expect(fileProblem(null)).toBe('Elegí un archivo o sacá una foto.')
    expect(fileProblem({ type: 'application/msword', size: 1000 })).toMatch(/PDF o una imagen/)
    expect(fileProblem({ type: 'image/png', size: 0 })).toBe('El archivo está vacío.')
    expect(fileProblem({ type: 'image/png', size: maxDocumentBytes + 1 })).toMatch(/más de 10 MB/)
  })
})

describe('documentDateProblem', () => {
  it('no deja una fecha futura ni vacía', () => {
    expect(documentDateProblem('2026-12-23', '2026-12-23')).toBeNull()
    expect(documentDateProblem('2026-12-24', '2026-12-23')).toBe('La fecha del documento no puede ser posterior a hoy.')
    expect(documentDateProblem('', '2026-12-23')).toBe('Cargá la fecha del documento.')
  })
})

describe('formatBytes', () => {
  it('muestra KB o MB con coma decimal', () => {
    expect(formatBytes(350 * 1024)).toBe('350 KB')
    expect(formatBytes(1.25 * 1024 * 1024)).toBe('1,3 MB')
  })
})

describe('sortDocuments', () => {
  it('pone los vigentes primero, por fecha del documento, y los anulados al final', () => {
    const docs = [
      { id: 'viejo', document_date: '2026-10-01', created_at: '2026-10-02T10:00:00Z', deleted_at: null },
      { id: 'anulado', document_date: '2026-12-01', created_at: '2026-12-01T10:00:00Z', deleted_at: '2026-12-02T10:00:00Z' },
      { id: 'nuevo', document_date: '2026-11-15', created_at: '2026-11-20T10:00:00Z', deleted_at: null },
    ]
    expect(sortDocuments(docs).map((d) => d.id)).toEqual(['nuevo', 'viejo', 'anulado'])
  })
})

describe('hiddenNotice', () => {
  it('avisa cuántos documentos de la HC no se pueden ver', () => {
    expect(hiddenNotice(0)).toBeNull()
    expect(hiddenNotice(1)).toBe('Hay 1 documento de la historia clínica que tu rol no puede ver.')
    expect(hiddenNotice(3)).toBe('Hay 3 documentos de la historia clínica que tu rol no puede ver.')
  })
})
