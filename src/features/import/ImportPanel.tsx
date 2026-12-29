import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { listPatientStatuses } from '../coverage/coverageApi'
import { useInstitution } from '../institutions/institutionContext'
import { listPayers } from '../payers/payers'
import { runImport, saveMapping } from './importApi'
import { fieldLabels, mapHeader, parseCsv, reportSummary, toRecords, type ImportKind, type ImportReport } from './importRules'

interface Loaded {
  fileName: string
  records: Record<string, string>[]
  ignored: string[]
}

/** Importador (flujo 23): se corre, se mira el reporte, se corrige y se vuelve a correr. Carga todo o nada. */
export function ImportPanel() {
  const { current } = useInstitution()
  const [kind, setKind] = useState<ImportKind>('patients')
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [report, setReport] = useState<ImportReport | null>(null)
  const run = useMutation({
    mutationFn: (apply: boolean) => runImport(current.id, kind, loaded?.fileName ?? '', loaded?.records ?? [], apply),
    onSuccess: setReport,
  })

  async function onFile(file: File | undefined) {
    setReport(null)
    setLoaded(null)
    setFileError(null)
    if (file === undefined) return
    const rows = parseCsv(await file.text())
    const [header, ...body] = rows
    if (header === undefined || body.length === 0) {
      setFileError('El archivo está vacío o no es un CSV.')
      return
    }
    const { columns, missing, ignored } = mapHeader(header, kind)
    if (missing.length > 0) {
      setFileError(`Faltan columnas: ${missing.map((m) => fieldLabels[m] ?? m).join(', ')}.`)
      return
    }
    setLoaded({ fileName: file.name, records: toRecords(body, columns), ignored })
  }

  return (
    <Panel title="Importar datos">
      <div className="flex flex-col gap-4">
        <p className="text-[0.88rem] text-ink-2">
          Desde un CSV del sistema anterior. Primero se revisa y se muestra un reporte de conflictos; se carga solo cuando no queda ninguno. Se puede correr las veces que haga falta: lo que ya está
          se saltea.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="importKind" className="text-[0.84rem] font-semibold">
              Qué se importa
            </label>
            <select
              id="importKind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as ImportKind)
                setLoaded(null)
                setReport(null)
              }}
              className={`${selectClass} w-56`}
            >
              <option value="patients">Pacientes</option>
              <option value="authorizations">Autorizaciones</option>
            </select>
          </div>
          <label className={`${secondaryButtonClass} inline-flex h-11 cursor-pointer items-center`}>
            Elegir archivo CSV
            <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
          </label>
        </div>
        <p className="text-[0.8rem] text-ink-3">
          {kind === 'patients'
            ? 'Columnas: Documento, Apellido, Nombre, Nacimiento (obligatorias); Tipo de documento, Sexo, Teléfono, Email, Obra social, Afiliado, Estado.'
            : 'Columnas: Documento, Mes, Prestación (obligatorias); Estado, Cantidad, Vencimiento, Número. Primero importá los pacientes.'}
        </p>
        {fileError !== null && <Notice tone="danger">{fileError}</Notice>}
        {loaded !== null && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-[0.9rem]">
              <strong className="font-semibold">{loaded.fileName}</strong>: {loaded.records.length} filas.
              {loaded.ignored.length > 0 && <span className="text-ink-3"> Se ignoran: {loaded.ignored.join(', ')}.</span>}
            </p>
            <button type="button" disabled={run.isPending} onClick={() => run.mutate(false)} className={secondaryButtonClass}>
              {run.isPending && run.variables === false ? 'Revisando…' : 'Revisar'}
            </button>
          </div>
        )}
        {run.isError && <Notice tone="danger">{run.error.message}</Notice>}
        {report !== null && (
          <ReportView
            report={report}
            busy={run.isPending}
            onApply={() => run.mutate(true)}
            onRecheck={() => run.mutate(false)}
          />
        )}
      </div>
    </Panel>
  )
}

function ReportView({ report, busy, onApply, onRecheck }: { report: ImportReport; busy: boolean; onApply: () => void; onRecheck: () => void }) {
  const conflicts = report.rows.filter((r) => r.result === 'error')
  return (
    <div className="flex flex-col gap-3">
      <Notice tone={report.applied ? 'ok' : report.errors > 0 ? 'warn' : 'ok'}>
        {report.applied ? 'Importación terminada. ' : ''}
        {reportSummary(report)}.
      </Notice>
      {(report.unmappedPayers.length > 0 || report.unmappedStatuses.length > 0) && <MappingForm report={report} onSaved={onRecheck} />}
      {conflicts.length > 0 && (
        <div className="max-h-80 overflow-y-auto rounded-control border border-line">
          <table className="w-full text-[0.84rem]">
            <thead className="sticky top-0 bg-sunk">
              <tr className="text-left">
                <th className="px-2 py-1.5 font-semibold">Fila</th>
                <th className="px-2 py-1.5 font-semibold">Registro</th>
                <th className="px-2 py-1.5 font-semibold">Conflicto</th>
              </tr>
            </thead>
            <tbody>
              {conflicts.map((r) => (
                <tr key={r.row} className="border-t border-line align-top">
                  <td className="px-2 py-1.5 tabular-nums">{r.row + 1}</td>
                  <td className="px-2 py-1.5">
                    {r.name}
                    {r.document !== null && r.document !== r.name && <span className="text-ink-3"> · {r.document}</span>}
                  </td>
                  <td className="px-2 py-1.5">{r.problems.join(' · ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {conflicts.length > 0 && <p className="text-[0.84rem] text-ink-2">Corregí el archivo de origen y volvé a elegirlo. La fila cuenta la línea de títulos.</p>}
      {!report.applied && report.errors === 0 && report.toCreate > 0 && (
        <button type="button" disabled={busy} onClick={onApply} className={`self-start px-5 ${primaryButtonClass}`}>
          {busy ? 'Cargando…' : `Cargar ${report.toCreate} ${report.toCreate === 1 ? 'registro' : 'registros'}`}
        </button>
      )}
    </div>
  )
}

function MappingForm({ report, onSaved }: { report: ImportReport; onSaved: () => void }) {
  const { current } = useInstitution()
  const payers = useQuery({ queryKey: ['payers', current.id], queryFn: () => listPayers(current.id) })
  const statuses = useQuery({ queryKey: ['patient-statuses-billing', current.id], queryFn: () => listPatientStatuses(current.id) })
  const [choices, setChoices] = useState<Record<string, string>>({})
  const items = [
    ...report.unmappedPayers.map((text) => ({ kind: 'payer' as const, text })),
    ...report.unmappedStatuses.map((text) => ({ kind: 'status' as const, text })),
  ]
  const save = useMutation({
    mutationFn: async () => {
      for (const item of items) {
        const target = choices[`${item.kind}:${item.text}`]
        if (target !== undefined && target !== '') await saveMapping(current.id, item.kind, item.text, target)
      }
    },
    onSuccess: onSaved,
  })
  return (
    <div className="flex flex-col gap-2 rounded-control bg-sunk p-3">
      <p className="text-[0.88rem] font-semibold">Textos que no están en el catálogo. Decí a qué corresponde cada uno: queda guardado para las próximas corridas.</p>
      {items.map((item) => (
        <div key={`${item.kind}:${item.text}`} className="flex flex-wrap items-center gap-2 text-[0.88rem]">
          <span className="min-w-[12rem]">
            {item.kind === 'payer' ? 'Obra social' : 'Estado'} "<strong className="font-semibold">{item.text}</strong>" es
          </span>
          <select
            aria-label={`A qué corresponde ${item.text}`}
            value={choices[`${item.kind}:${item.text}`] ?? ''}
            onChange={(e) => setChoices({ ...choices, [`${item.kind}:${item.text}`]: e.target.value })}
            className={`${selectClass} h-9 w-64`}
          >
            <option value="">Elegí…</option>
            {(item.kind === 'payer' ? (payers.data ?? []) : (statuses.data ?? [])).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
      ))}
      {save.isError && <Notice tone="danger">{save.error.message}</Notice>}
      <button type="button" disabled={save.isPending || Object.values(choices).every((v) => v === '')} onClick={() => save.mutate()} className={`self-start px-4 ${primaryButtonClass}`}>
        {save.isPending ? 'Guardando…' : 'Guardar y volver a revisar'}
      </button>
    </div>
  )
}
