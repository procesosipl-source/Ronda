import { describe, expect, it } from 'vitest'
import exampleCsv from '../../../docs/importador/pacientes-ejemplo.csv?raw'
import { mapHeader, parseCsv, reportSummary, toRecords } from './importRules'

describe('importador: lectura del CSV', () => {
  it('lee punto y coma, comillas y saltos de línea de Windows', () => {
    expect(parseCsv('\uFEFFa;b;c\r\n1;"dos; tres";"con ""comillas"""\r\n\r\n')).toEqual([
      ['a', 'b', 'c'],
      ['1', 'dos; tres', 'con "comillas"'],
    ])
  })

  it('lee comas si el archivo usa comas', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ])
  })

  it('reconoce las columnas aunque estén escritas de otra forma', () => {
    const { columns, missing, ignored } = mapHeader(['DNI', 'Apellido', 'Nombres', 'Fecha de nacimiento', 'Obra Social', 'Nro. Afiliado', 'Observaciones'], 'patients')
    expect(columns).toEqual({ document_number: 0, last_name: 1, first_name: 2, birth_date: 3, payer: 4, member_number: 5 })
    expect(missing).toEqual([])
    expect(ignored).toEqual(['Observaciones'])
  })

  it('avisa las columnas obligatorias que faltan', () => {
    expect(mapHeader(['Documento', 'Mes'], 'authorizations').missing).toEqual(['service'])
  })

  it('el archivo de ejemplo ficticio se lee completo', () => {
    const [header, ...rows] = parseCsv(exampleCsv)
    const { columns, missing } = mapHeader(header ?? [], 'patients')
    expect(missing).toEqual([])
    const records = toRecords(rows, columns)
    expect(records).toHaveLength(5)
    expect(records[0]).toMatchObject({ document_number: '30.111.222', payer: 'O.S.E.P.', status: 'En tratamiento' })
  })

  it('resume el reporte', () => {
    const base = { runId: 'r', rows: [], unmappedPayers: [], unmappedStatuses: [] }
    expect(reportSummary({ ...base, applied: false, total: 5, toCreate: 2, existing: 1, errors: 2 })).toBe('5 filas · 2 para cargar · 1 ya estaban · 2 con conflictos')
    expect(reportSummary({ ...base, applied: true, total: 2, toCreate: 2, existing: 0, errors: 0 })).toBe('2 filas · 2 cargadas')
  })
})
