import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { displayName } from '../patients/patientRules'
import { professionalName } from '../professionals/professionalRules'
import { agendaViewerRoles } from './agendaApi'
import { formatShortDay, mendozaDateTime } from './agendaRules'
import { AppointmentDetail, type AppointmentSummary } from './AppointmentActions'
import { listPatientUpcoming, type PatientAppointment } from './appointmentsApi'

/** Próximos turnos del paciente, con cualquier profesional. Se dan desde la Agenda; acá se cancelan o reprograman. */
export function PatientAppointmentsPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const queryClient = useQueryClient()
  const seesAll = current.roles.some((role) => agendaViewerRoles.includes(role.code))
  const [open, setOpen] = useState<AppointmentSummary | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const upcoming = useQuery({
    queryKey: ['patient-appointments', current.id, patientId],
    queryFn: () => listPatientUpcoming(current.id, patientId),
  })

  useEffect(() => {
    if (message === null) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  // Opera el turno quien maneja la agenda o el profesional del turno (la base lo vuelve a controlar).
  const canAct = (a: PatientAppointment) => seesAll || (a.professional?.user_id != null && a.professional.user_id === userId)
  const summary = (a: PatientAppointment): AppointmentSummary => ({
    id: a.id,
    professionalId: a.professional_id,
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    status: a.status,
    isOverbook: a.is_overbook,
    patientId: a.patient?.id ?? null,
    patientName: a.patient !== null ? displayName(a.patient) : 'Paciente',
    professionalName: a.professional !== null ? professionalName(a.professional) : '',
    sessionTypeName: a.session_type?.name ?? '',
    siteName: a.site?.name ?? '',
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
      {message !== null && (
        <div className="mb-3">
          <Notice tone="ok">{message}</Notice>
        </div>
      )}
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
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-b border-line py-2.5 last:border-b-0">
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
                <button type="button" onClick={() => setOpen(summary(a))} className="text-[0.84rem] font-semibold text-primary hover:underline">
                  Ver
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <Modal title="Turno" open={open !== null} onClose={() => setOpen(null)}>
        {open !== null && (
          <AppointmentDetail
            appointment={open}
            canAct={upcoming.data?.some((a) => a.id === open.id && canAct(a)) ?? false}
            onDone={(text) => {
              setOpen(null)
              setMessage(text)
              void queryClient.invalidateQueries({ queryKey: ['patient-appointments', current.id] })
              void queryClient.invalidateQueries({ queryKey: ['appointments', current.id] })
              void queryClient.invalidateQueries({ queryKey: ['availability', current.id] })
            }}
          />
        )}
      </Modal>
    </Panel>
  )
}
