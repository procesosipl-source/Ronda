/** Importador (flujo 23, ADR 0024): leer el CSV y reconocer las columnas. La validación la hace la base. */

export type ImportKind = 'patients' | 'authorizations'

/** Lee un CSV con comas o punto y coma (el que más aparezca en la primera línea), con comillas. */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const separator = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === separator) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && clean[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

function key(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** Nombres de columna que se aceptan para cada campo (en el archivo del sistema viejo pueden variar). */
export const columnAliases: Record<ImportKind, Record<string, string[]>> = {
  patients: {
    document_type: ['tipodocumento', 'tipodoc', 'tipo'],
    document_number: ['documento', 'dni', 'nrodocumento', 'numerodocumento', 'nrodoc'],
    last_name: ['apellido', 'apellidos'],
    first_name: ['nombre', 'nombres'],
    birth_date: ['nacimiento', 'fechanacimiento', 'fechadenacimiento', 'fnac'],
    registered_sex: ['sexo', 'sexoregistral'],
    phone: ['telefono', 'celular', 'tel'],
    email: ['email', 'correo', 'mail'],
    payer: ['obrasocial', 'os', 'cobertura', 'prepaga'],
    member_number: ['afiliado', 'nroafiliado', 'numeroafiliado', 'numerodeafiliado'],
    status: ['estado'],
  },
  authorizations: {
    document_number: ['documento', 'dni', 'nrodocumento'],
    period: ['mes', 'periodo'],
    service: ['prestacion', 'codigo', 'codigoprestacion'],
    status: ['estado'],
    quantity: ['cantidad', 'sesiones', 'cantidadautorizada'],
    expires_on: ['vencimiento', 'vence', 'fechavencimiento'],
    payer_reference: ['numero', 'nroautorizacion', 'numeroautorizacion', 'numeroobrasocial'],
  },
}

export const requiredColumns: Record<ImportKind, string[]> = {
  patients: ['document_number', 'last_name', 'first_name', 'birth_date'],
  authorizations: ['document_number', 'period', 'service'],
}

export const fieldLabels: Record<string, string> = {
  document_number: 'Documento',
  last_name: 'Apellido',
  first_name: 'Nombre',
  birth_date: 'Nacimiento',
  period: 'Mes',
  service: 'Prestación',
}

/** Qué columna del archivo es cada campo. Las que no se reconocen se ignoran. */
export function mapHeader(header: string[], kind: ImportKind): { columns: Record<string, number>; missing: string[]; ignored: string[] } {
  const aliases = columnAliases[kind]
  const columns: Record<string, number> = {}
  const ignored: string[] = []
  header.forEach((name, index) => {
    const k = key(name)
    const field = Object.entries(aliases).find(([, list]) => list.includes(k))?.[0]
    if (field !== undefined && columns[field] === undefined) columns[field] = index
    else if (name.trim() !== '') ignored.push(name.trim())
  })
  return { columns, missing: requiredColumns[kind].filter((f) => columns[f] === undefined), ignored }
}

/** Filas del archivo → objetos con las claves que espera la base. */
export function toRecords(rows: string[][], columns: Record<string, number>): Record<string, string>[] {
  return rows.map((row) => Object.fromEntries(Object.entries(columns).map(([field, index]) => [field, (row[index] ?? '').trim()])))
}

export interface ImportReport {
  runId: string
  applied: boolean
  total: number
  toCreate: number
  existing: number
  errors: number
  rows: { row: number; name: string; document: string | null; result: 'create' | 'exists' | 'error'; problems: string[] }[]
  unmappedPayers: string[]
  unmappedStatuses: string[]
}

export function reportSummary(r: ImportReport): string {
  const parts = [`${r.total} filas`]
  if (r.applied) parts.push(`${r.toCreate} cargadas`)
  else parts.push(`${r.toCreate} para cargar`)
  if (r.existing > 0) parts.push(`${r.existing} ya estaban`)
  if (r.errors > 0) parts.push(`${r.errors} con conflictos`)
  return parts.join(' · ')
}
