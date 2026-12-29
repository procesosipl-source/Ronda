import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate } from '../patients/patientRules'
import { mendozaDateTime } from '../schedule/agendaRules'
import { NursingControlForm } from './NursingControlForm'
import { patientNursingControls } from './nursingApi'
import { outOfRangeLabel, vitalsSummary } from './nursingRules'

/** Controles de enfermería de los últimos 7 días en la ficha (flujo 16). Solo aparece si hay controles o si se pueden cargar. */
export function PatientNursingPanel({ patientId, patientName }: { patientId: string; patientName: string }) {
  const { current } = useInstitution()
  const enabled = current.modules.includes('medication')
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState<{ text: string; warn: boolean } | null>(null)
  const query = useQuery({ queryKey: ['nursing-controls', current.id, patientId], enabled, queryFn: () => patientNursingControls(current.id, patientId) })
  if (!enabled || query.data === undefined || query.data === null) {
    return query.isError ? <Notice tone="danger">{query.error.message}</Notice> : null
  }
  const { canRecord, controls } = query.data
  if (!canRecord && controls.length === 0) return null

  return (
    <Panel
      title="Controles de enfermería"
      action={
        canRecord ? (
          <button type="button" onClick={() => setOpen(true)} className={tertiaryButtonClass}>
            Cargar control
          </button>
        ) : undefined
      }
    >
      {notice !== null && <Notice tone={notice.warn ? 'warn' : 'ok'}>{notice.text}</Notice>}
      {controls.length === 0 ? (
        <p className="text-ink-2">Sin controles en los últimos 7 días.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {controls.map((c) => {
            const when = mendozaDateTime(c.takenAt)
            return (
              <li key={c.id} className="flex flex-col gap-0.5 py-2">
                <p className="text-[0.84rem] text-ink-3">
                  {formatDate(when.date)} {when.time} · {c.recordedBy ?? ''}
                  {c.addenda > 0 && ` · ${c.addenda === 1 ? '1 adenda' : `${c.addenda} adendas`}`}
                </p>
                {vitalsSummary(c) !== '' && <p className="font-semibold">{vitalsSummary(c)}</p>}
                {c.outOfRange.length > 0 && <p className="text-[0.88rem] font-semibold text-danger">Fuera de rango: {outOfRangeLabel(c.outOfRange)}</p>}
                {c.note !== null && <p className="text-[0.9rem] text-ink-2">{c.note}</p>}
              </li>
            )
          })}
        </ul>
      )}
      <Modal title={`Control · ${patientName}`} open={open} onClose={() => setOpen(false)}>
        {open && (
          <NursingControlForm
            patientId={patientId}
            patientName={patientName}
            onDone={(text, out) => {
              setOpen(false)
              setNotice({ text, warn: out.length > 0 })
              void queryClient.invalidateQueries({ queryKey: ['nursing-controls', current.id, patientId] })
              void queryClient.invalidateQueries({ queryKey: ['nursing-overview', current.id] })
            }}
          />
        )}
      </Modal>
    </Panel>
  )
}
