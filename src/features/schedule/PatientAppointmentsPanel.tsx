import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { Notice } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { professionalName } from '../professionals/professionalRules'
import { formatShortDay, mendozaDateTime } from './agendaRules'
import { listPatientUpcoming } from './appointmentsApi'

/** Próximos turnos del paciente, con cualquier profesional. Los turnos se dan desde la Agenda. */
export function PatientAppointmentsPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const upcoming = useQuery({
    queryKey: ['patient-appointments', current.id, patientId],
    queryFn: () => listPatientUpcoming(current.id, patientId),
  })

  return (
    <Panel
      title="Próximos turnos"
      action={
        <Link to="/agenda" className={`inline-flex items-center ${secondaryButtonClass}`}>
          Ir a la agenda
        </Link>
      }
    >
      {upcoming.isError ? (
        <Notice tone="danger">{upcoming.error.message}</Notice>
      ) : upcoming.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : upcoming.data.length === 0 ? (
        <p className="text-ink-2">No tiene turnos por delante. Se dan desde la Agenda, eligiendo al profesional.</p>
      ) : (
        <ul className="-my-2">
          {upcoming.data.map((a) => {
            const local = mendozaDateTime(a.starts_at)
            return (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-line py-2.5 last:border-b-0">
                <span className="w-28 font-semibold tabular-nums">
                  {formatShortDay(local.date)} {local.time}
                </span>
                <span className="min-w-[160px] flex-1 text-[0.9rem]">
                  {a.professional !== null && professionalName(a.professional)} · {a.session_type?.name}
                  <span className="block text-[0.8rem] text-ink-3">
                    {a.site?.name}
                    {a.series_id !== null && ' · se repite'}
                    {a.is_overbook && ' · sobreturno'}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
