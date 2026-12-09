import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { toneClasses } from '../day-panel/tones'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, todayInMendoza } from '../patients/patientRules'
import { professionalName } from '../professionals/professionalRules'
import { agendaViewerRoles } from '../schedule/agendaApi'
import { formatShortDay, mendozaDateTime } from '../schedule/agendaRules'
import { AppointmentDetail, type AppointmentSummary } from '../schedule/AppointmentActions'
import { listPatientHistory, type HistoryRow } from './attendanceApi'
import {
  attendanceKind,
  attendanceKindLabels,
  attendanceMonths,
  attendanceStatusLabel,
  attendanceSummary,
  windowStart,
  type AttendanceKind,
} from './attendanceRules'

const kinds: AttendanceKind[] = ['attended', 'no_show', 'cancelled_patient', 'cancelled_institution']

const kindTone: Record<AttendanceKind, keyof typeof toneClasses> = {
  attended: 'ok',
  no_show: 'danger',
  cancelled_patient: 'neutral',
  cancelled_institution: 'neutral',
}

/** Asistencia del paciente en los últimos meses (flujo 06, ADR 0013): contadores que filtran y la lista de turnos pasados. */
export function PatientAttendancePanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const queryClient = useQueryClient()
  const seesAll = current.roles.some((role) => agendaViewerRoles.includes(role.code))
  const from = windowStart(todayInMendoza())
  const [filter, setFilter] = useState<AttendanceKind | null>(null)
  const [open, setOpen] = useState<HistoryRow | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const history = useQuery({
    queryKey: ['patient-history', current.id, patientId, from],
    queryFn: () => listPatientHistory(current.id, patientId, from),
  })

  useEffect(() => {
    if (message === null) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  const canAct = (a: HistoryRow) => seesAll || (a.professional?.user_id != null && a.professional.user_id === userId)
  const summaryOf = (a: HistoryRow): AppointmentSummary => ({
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
    noShowBySystem: a.no_show_by_system,
    noShowCorrectedAt: a.no_show_corrected_at,
    noShowCorrectionReason: a.no_show_correction_reason,
  })

  const rows = history.data ?? []
  const summary = attendanceSummary(rows)
  const shown = filter === null ? rows : rows.filter((a) => attendanceKind(a) === filter)

  return (
    <Panel title="Asistencia">
      {message !== null && (
        <div className="mb-3">
          <Notice tone="ok">{message}</Notice>
        </div>
      )}
      {history.isError ? (
        <Notice tone="danger">{history.error.message}</Notice>
      ) : history.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : rows.length === 0 ? (
        <p className="text-ink-2">No tiene turnos pasados en los últimos {attendanceMonths} meses.</p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-ink-2">
            Últimos {attendanceMonths} meses
            {summary.rate !== null && (
              <>
                {' · '}
                <strong className="font-semibold text-ink">vino al {summary.rate} %</strong> de los turnos que no se cancelaron
              </>
            )}
          </p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por">
            {kinds.map((kind) => {
              const active = filter === kind
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(active ? null : kind)}
                  className={`h-9 rounded-control border px-3 text-[0.88rem] font-semibold ${active ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface hover:bg-sunk'}`}
                >
                  {attendanceKindLabels[kind]} · {summary[kind]}
                </button>
              )
            })}
          </div>
          {shown.length === 0 ? (
            <p className="text-[0.9rem] text-ink-3">No hay turnos con ese filtro.</p>
          ) : (
            <ul className="-my-1">
              {shown.map((a) => {
                const local = mendozaDateTime(a.starts_at)
                const kind = attendanceKind(a)
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                    <span className="w-28 font-semibold tabular-nums">
                      {formatShortDay(local.date)} {local.time}
                    </span>
                    <span className="min-w-[160px] flex-1 text-[0.9rem]">
                      {a.professional !== null && professionalName(a.professional)} · {a.session_type?.name}
                      {a.status === 'cancelled' && a.cancel_reason !== null && <span className="block text-[0.8rem] text-ink-3">{a.cancel_reason}</span>}
                    </span>
                    {kind !== null && (
                      <span className={`rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold ${toneClasses[kindTone[kind]]}`}>{attendanceStatusLabel(a)}</span>
                    )}
                    <button type="button" onClick={() => setOpen(a)} className="text-[0.84rem] font-semibold text-primary hover:underline">
                      Ver
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      <Modal title="Turno" open={open !== null} onClose={() => setOpen(null)}>
        {open !== null && (
          <AppointmentDetail
            appointment={summaryOf(open)}
            canAct={canAct(open)}
            onDone={(text) => {
              setOpen(null)
              setMessage(text)
              void queryClient.invalidateQueries({ queryKey: ['patient-history', current.id] })
              void queryClient.invalidateQueries({ queryKey: ['appointments', current.id] })
              void queryClient.invalidateQueries({ queryKey: ['day-panel', current.id] })
            }}
          />
        )}
      </Modal>
    </Panel>
  )
}
