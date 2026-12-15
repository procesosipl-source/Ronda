import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { Notice } from '../../components/Notice'
import { formatDateTime } from '../../lib/dates'
import { supabase } from '../../lib/supabase'
import { useInstitution } from '../institutions/institutionContext'
import { getPatient, searchPatients } from '../patients/patientsApi'
import { displayName, listName } from '../patients/patientRules'
import { auditPageSize, listAuditLog, listAuditPeople } from './auditApi'
import { detailText } from './auditRules'
import { roleNames } from './roleNames'

/**
 * Auditoría de la institución activa (flujo 22). Solo la lee Dirección: lo garantiza RLS en la base.
 * Esta pantalla solo muestra lo que la base devuelve.
 */
export function AuditPage() {
  const { current } = useInstitution()
  const isDirector = current.roles.some((role) => role.code === 'director')

  if (!isDirector) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Auditoría</h1>
        <p className="mt-2 text-ink-2">Esta sección es solo para Dirección.</p>
      </section>
    )
  }

  return <AuditLog />
}

function AuditLog() {
  const { current } = useInstitution()
  const [searchParams, setSearchParams] = useSearchParams()
  const [actionId, setActionId] = useState<string>('')
  const [page, setPage] = useState(0)
  // Paciente y persona van en la dirección, para poder llegar desde la ficha del paciente.
  const patientId = searchParams.get('paciente') ?? ''
  const userId = searchParams.get('persona') ?? ''

  function setParam(key: 'paciente' | 'persona', value: string) {
    const next = new URLSearchParams(searchParams)
    if (value === '') next.delete(key)
    else next.set(key, value)
    setSearchParams(next, { replace: true })
    setPage(0)
  }

  const actions = useQuery({
    queryKey: ['audit-actions'],
    queryFn: async () => {
      const { data, error } = await supabase.from('audit_action').select('id, name').order('name')
      if (error !== null) throw error
      return data
    },
  })
  const people = useQuery({
    queryKey: ['audit-people', current.id],
    queryFn: () => listAuditPeople(current.id),
  })
  const patient = useQuery({
    queryKey: ['patient', current.id, patientId],
    enabled: patientId !== '',
    queryFn: () => getPatient(current.id, patientId),
  })

  const log = useQuery({
    queryKey: ['audit-log', current.id, actionId, userId, patientId, page],
    placeholderData: keepPreviousData,
    queryFn: () => listAuditLog(current.id, { actionId, userId, patientId }, page),
  })

  const total = log.data?.total ?? 0
  const lastPage = Math.max(0, Math.ceil(total / auditPageSize) - 1)
  const filtered = actionId !== '' || userId !== '' || patientId !== ''

  return (
    <section>
      <h1 className="text-[1.6rem] font-semibold">Auditoría</h1>
      <p className="mt-1 text-ink-2">Quién hizo qué y cuándo en {current.name}. Nadie puede modificar ni borrar estos registros.</p>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-[0.84rem] text-ink-3">
          Acción
          <select
            value={actionId}
            onChange={(event) => {
              setActionId(event.target.value)
              setPage(0)
            }}
            className={selectClass}
          >
            <option value="">Todas</option>
            {actions.data?.map((action) => (
              <option key={action.id} value={action.id}>
                {action.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[0.84rem] text-ink-3">
          Persona
          <select value={userId} onChange={(event) => setParam('persona', event.target.value)} className={selectClass}>
            <option value="">Todas</option>
            {people.data?.map((person) => (
              <option key={person.user_id} value={person.user_id}>
                {person.user_name}
              </option>
            ))}
          </select>
        </label>
        {patientId === '' ? (
          <PatientFilter onPick={(id) => setParam('paciente', id)} />
        ) : (
          <span className="flex h-9 items-center gap-2 rounded-control border border-primary bg-primary-soft px-3 text-[0.88rem] text-primary">
            <span>
              Paciente: <strong className="font-semibold">{patient.data != null ? displayName(patient.data) : '…'}</strong>
            </span>
            <button type="button" onClick={() => setParam('paciente', '')} className="font-semibold underline" aria-label="Quitar el filtro de paciente">
              Quitar
            </button>
          </span>
        )}
      </div>

      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {log.isError ? (
          <div className="p-4">
            <Notice tone="danger">No pudimos cargar la auditoría. Revisá tu conexión y volvé a intentar.</Notice>
          </div>
        ) : log.isPending ? (
          <p role="status" className="p-4 text-ink-3">
            Cargando…
          </p>
        ) : log.data.rows.length === 0 ? (
          <p className="p-4 text-ink-2">
            {filtered ? 'No hay registros con esos filtros. Probá sacando alguno.' : 'Todavía no hay registros. Cada ingreso a la institución va a aparecer acá.'}
          </p>
        ) : (
          <table className="w-full min-w-[640px] border-collapse text-left text-[0.9rem]">
            <thead>
              <tr className="border-b border-line text-[0.8rem] text-ink-3">
                <th className="px-4 py-2.5 font-semibold">Fecha y hora</th>
                <th className="px-4 py-2.5 font-semibold">Persona</th>
                <th className="px-4 py-2.5 font-semibold">Rol</th>
                <th className="px-4 py-2.5 font-semibold">Acción</th>
                <th className="px-4 py-2.5 font-semibold">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {log.data.rows.map((row) => (
                <tr key={row.id} className="border-b border-line last:border-b-0 hover:bg-sunk">
                  <td className="px-4 py-2.5 whitespace-nowrap tabular-nums">{formatDateTime(row.occurred_at)}</td>
                  <td className="px-4 py-2.5">{row.user_name ?? 'Sistema'}</td>
                  <td className="px-4 py-2.5 text-ink-2">{roleNames(row.role_codes) || 'Sin rol en esta institución'}</td>
                  <td className={`px-4 py-2.5 ${row.action?.code === 'access_denied' ? 'font-semibold text-danger' : ''}`}>{row.action?.name}</td>
                  <td className="px-4 py-2.5 text-ink-2">{detailText(row.details, row.patientName)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {total > auditPageSize && (
        <div className="mt-3 flex items-center justify-end gap-3 text-[0.84rem] text-ink-3">
          <span>
            Página {page + 1} de {lastPage + 1}
          </span>
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className="h-9 rounded-control border border-line bg-surface px-3 font-semibold text-ink hover:bg-sunk disabled:opacity-50"
          >
            Anterior
          </button>
          <button
            type="button"
            disabled={page >= lastPage}
            onClick={() => setPage((p) => p + 1)}
            className="h-9 rounded-control border border-line bg-surface px-3 font-semibold text-ink hover:bg-sunk disabled:opacity-50"
          >
            Siguiente
          </button>
        </div>
      )}
    </section>
  )
}

const selectClass = 'h-9 rounded-control border border-line bg-surface px-2 text-[0.88rem] text-ink'

/** Buscar un paciente por nombre o documento para filtrar la auditoría. */
function PatientFilter({ onPick }: { onPick: (patientId: string) => void }) {
  const { current } = useInstitution()
  const [text, setText] = useState('')
  const query = text.trim()
  const results = useQuery({
    queryKey: ['patient-search', current.id, query],
    enabled: query.length >= 2,
    queryFn: () => searchPatients(current.id, query),
  })
  return (
    <div className="relative">
      <label className="flex items-center gap-2 text-[0.84rem] text-ink-3">
        Paciente
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Nombre o documento"
          className="h-9 w-56 rounded-control border border-line bg-surface px-2 text-[0.88rem] text-ink"
        />
      </label>
      {query.length >= 2 && results.data !== undefined && (
        <ul className="absolute right-0 z-10 mt-1 max-h-72 w-72 overflow-y-auto rounded-control border border-line bg-surface shadow-card">
          {results.data.length === 0 ? (
            <li className="px-3 py-2 text-[0.84rem] text-ink-3">No encontramos pacientes con eso.</li>
          ) : (
            results.data.slice(0, 8).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setText('')
                    onPick(p.id)
                  }}
                  className="w-full px-3 py-2 text-left text-[0.88rem] hover:bg-sunk"
                >
                  {listName(p)} <span className="text-ink-3">· {p.document_number}</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
