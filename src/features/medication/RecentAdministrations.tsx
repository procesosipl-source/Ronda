import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { tertiaryButtonClass } from '../../components/Notice'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate } from '../patients/patientRules'
import { mendozaDateTime } from '../schedule/agendaRules'
import { patientAdministrations } from './medicationApi'
import { reasonLabel } from './roundRules'

/** Tomas registradas de los últimos 7 días (flujo 15: lo registrado en la ronda se ve en la ficha). Las corregidas, tachadas. */
export function RecentAdministrations({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const [open, setOpen] = useState(false)
  const query = useQuery({ queryKey: ['patient-administrations', current.id, patientId], queryFn: () => patientAdministrations(current.id, patientId) })
  const rows = query.data ?? []
  if (rows.length === 0) return null
  const notGiven = rows.filter((r) => r.status === 'not_administered' && !r.replaced).length
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setOpen(!open)} className={tertiaryButtonClass}>
        {open ? 'Ocultar las tomas' : `Tomas de los últimos 7 días (${rows.filter((r) => !r.replaced).length}${notGiven > 0 ? `, ${notGiven} sin administrar` : ''})`}
      </button>
      {open && (
        <ul className="mt-2 flex flex-col gap-1.5 text-[0.88rem]">
          {rows.map((r) => {
            const when = mendozaDateTime(r.administeredAt ?? r.recordedAt)
            return (
              <li key={r.id} className={r.replaced ? 'text-ink-3 line-through' : r.status === 'not_administered' ? 'text-danger' : undefined}>
                {formatDate(r.scheduledDate ?? when.date)} {r.scheduledTime ?? 'a demanda'} · {r.medication} {r.dose} ·{' '}
                {r.status === 'administered'
                  ? `administrada ${when.time}`
                  : `no administrada: ${reasonLabel(r.reasonCode)}${r.reasonNote === null ? '' : ` (${r.reasonNote})`}`}
                {r.recordedBy !== null && <span className="text-ink-3"> · {r.recordedBy}</span>}
                {r.correctionReason !== null && <span className="text-ink-3"> · corregida: {r.correctionReason}</span>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
