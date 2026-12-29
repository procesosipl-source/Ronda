import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate } from '../patients/patientRules'
import { mendozaDateTime } from '../schedule/agendaRules'
import { patientAdmission } from './inpatientApi'
import { daysLabel, dischargeKindLabels, warningTone } from './inpatientRules'

/** Internación en la ficha del paciente: la abierta con sus días, o la última con su egreso. */
export function PatientAdmissionPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const enabled = current.modules.includes('inpatient')
  const query = useQuery({ queryKey: ['patient-admission', current.id, patientId], enabled, queryFn: () => patientAdmission(current.id, patientId) })
  if (!enabled || query.data === undefined || query.data === null) {
    return query.isError ? <Notice tone="danger">{query.error.message}</Notice> : null
  }
  const a = query.data
  const open = a.dischargedAt === null
  const tone = warningTone[a.days.warning]
  return (
    <Panel
      title={open ? 'Internación en curso' : 'Última internación'}
      action={
        <Link to="/internacion" className={tertiaryButtonClass}>
          Ver internación
        </Link>
      }
    >
      <p className="text-[0.9rem]">
        Ingresó el {formatDate(mendozaDateTime(a.admittedAt).date)}
        {a.bed !== null && ` · ${a.bed.roomName} · ${a.bed.bedName}`}
        {a.kind === 'involuntary' && ' · Involuntaria'}
      </p>
      {open ? (
        <p className={`mt-1 font-semibold ${tone.text}`}>{daysLabel(a.days)}</p>
      ) : (
        <p className="mt-1 text-[0.9rem] text-ink-2">
          Egreso el {formatDate(mendozaDateTime(a.dischargedAt ?? a.admittedAt).date)} · {dischargeKindLabels[a.dischargeKind ?? ''] ?? ''}
          {a.dischargeReason !== null && ` · ${a.dischargeReason}`}
        </p>
      )}
    </Panel>
  )
}
