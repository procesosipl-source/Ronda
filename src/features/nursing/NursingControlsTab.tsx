import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { mendozaDateTime } from '../schedule/agendaRules'
import { NursingControlForm } from './NursingControlForm'
import { nursingOverview, type OverviewPatient } from './nursingApi'
import { outOfRangeLabel, vitalsSummary } from './nursingRules'

/** Pestaña Controles de la ronda: internados con su último control, los fuera de rango de 24 horas y Cargar control. */
export function NursingControlsTab() {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [target, setTarget] = useState<OverviewPatient | null>(null)
  const [notice, setNotice] = useState<{ text: string; warn: boolean } | null>(null)
  const overview = useQuery({ queryKey: ['nursing-overview', current.id], queryFn: () => nursingOverview(current.id), refetchInterval: 60_000 })

  if (overview.isError) return <Notice tone="danger">{overview.error.message}</Notice>
  if (overview.isPending) {
    return (
      <p role="status" className="text-ink-3">
        Cargando…
      </p>
    )
  }
  if (overview.data === null) return <p className="text-ink-2">Tu rol no ve los controles de enfermería.</p>
  const { canRecord, patients } = overview.data
  const alerts = patients.filter((p) => p.alerts.length > 0)

  return (
    <div className="flex flex-col gap-3">
      {notice !== null && <Notice tone={notice.warn ? 'warn' : 'ok'}>{notice.text}</Notice>}
      {alerts.length > 0 && (
        <Notice tone="danger">
          Fuera de rango en las últimas 24 horas: {alerts.map((p) => `${p.patientName} (${outOfRangeLabel(p.alerts[0]?.outOfRange ?? [])})`).join(' · ')}
        </Notice>
      )}
      {patients.length === 0 && <p className="text-ink-2">No hay pacientes internados que puedas ver.</p>}
      <ul className="flex flex-col gap-3">
        {patients.map((p) => (
          <li key={p.patientId} className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
            <div>
              <Link to={`/pacientes/${p.patientId}`} className="font-semibold hover:underline">
                {p.patientName}
              </Link>
              {p.bed !== null && <span className="text-[0.88rem] text-ink-3"> · {p.bed}</span>}
            </div>
            {p.last === null ? (
              <p className="text-[0.9rem] text-ink-2">Sin controles todavía.</p>
            ) : (
              <p className="text-[0.9rem]">
                <span className="text-ink-3">Último {mendozaDateTime(p.last.takenAt).time}:</span> {vitalsSummary(p.last) || 'solo nota'}
                {p.last.outOfRange.length > 0 && <span className="font-semibold text-danger"> · {outOfRangeLabel(p.last.outOfRange)}</span>}
              </p>
            )}
            {canRecord && (
              <button type="button" onClick={() => setTarget(p)} className={`${secondaryButtonClass} h-11`}>
                Cargar control
              </button>
            )}
          </li>
        ))}
      </ul>
      <Modal title={target === null ? '' : `Control · ${target.patientName}`} open={target !== null} onClose={() => setTarget(null)}>
        {target !== null && (
          <NursingControlForm
            patientId={target.patientId}
            patientName={target.patientName}
            onDone={(text, out) => {
              setTarget(null)
              setNotice({ text, warn: out.length > 0 })
              void queryClient.invalidateQueries({ queryKey: ['nursing-overview', current.id] })
              void queryClient.invalidateQueries({ queryKey: ['nursing-controls'] })
            }}
          />
        )}
      </Modal>
    </div>
  )
}
