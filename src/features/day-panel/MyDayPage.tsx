import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, todayInMendoza } from '../patients/patientRules'
import { professionalName } from '../professionals/professionalRules'
import { getMyProfessional } from '../schedule/agendaApi'
import { listMyAttended } from '../clinical-notes/clinicalNotesApi'
import { activitiesOnWeekday, scheduleLabel } from '../groups/groupRules'
import { listGroupActivities } from '../groups/groupsApi'
import { pendingNotes, pendingNotesDays } from '../clinical-notes/clinicalNoteRules'
import { NoteEditor } from '../clinical-notes/NoteEditor'
import { blockSpanForDay, formatLongDay, formatShortDay, mendozaDateTime } from '../schedule/agendaRules'
import { AppointmentDetail } from '../schedule/AppointmentActions'
import { listBlocks } from '../schedule/blocksApi'
import { advanceAppointment, currentPayer, listDayAppointments, type PanelAppointment, type Step } from './dayPanelApi'
import { minutesBetween, myDayParts, statusTag } from './dayPanelRules'
import { summaryOf } from './summary'
import { toneClasses } from './tones'

/**
 * Mi día (docs/pantallas/panel-del-dia.md, sección 2): el inicio del profesional, en el celular y en la PC.
 * Prioriza lo que está pasando ahora: quién está en consulta, quién sigue y el resto del día.
 */
export function MyDayPage() {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const queryClient = useQueryClient()
  const today = todayInMendoza()
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState<PanelAppointment | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'danger'; text: string } | null>(null)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const mine = useQuery({
    queryKey: ['my-professional', current.id, userId],
    enabled: userId !== '',
    queryFn: () => getMyProfessional(current.id, userId),
  })
  const professionalId = mine.data?.id ?? ''
  const appointments = useQuery({
    queryKey: ['day-panel', current.id, today],
    enabled: professionalId !== '',
    refetchInterval: 60_000,
    queryFn: () => listDayAppointments(current.id, today),
  })
  const blocks = useQuery({
    queryKey: ['blocks', current.id, professionalId, 'day', today],
    enabled: professionalId !== '',
    queryFn: () => listBlocks(current.id, { professionalId }, today, today),
  })
  // Evoluciones (semana 16): la del turno en consulta y las que faltan de los últimos días.
  const notesFrom = shiftDate(today, -pendingNotesDays)
  const recent = useQuery({
    queryKey: ['pending-notes', current.id, professionalId, notesFrom],
    enabled: professionalId !== '',
    queryFn: () => listMyAttended(current.id, professionalId, notesFrom),
  })
  const [writing, setWriting] = useState<Writing | null>(null)
  // Grupos que coordina y tocan hoy (flujo 09).
  const groups = useQuery({
    queryKey: ['group-activities', current.id],
    enabled: professionalId !== '',
    queryFn: () => listGroupActivities(current.id),
  })
  const todayGroups = activitiesOnWeekday((groups.data ?? []).filter((g) => g.professional_id === professionalId), isoWeekday(today))

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['day-panel', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['appointments', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['patient-appointments', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['pending-notes', current.id] })
  }
  const step = useMutation({
    mutationFn: (v: { id: string; step: Step }) => advanceAppointment(current.id, v.id, v.step),
    onSuccess: () => {
      setMessage(null)
      refresh()
    },
    onError: (error) => setMessage({ tone: 'danger', text: error.message }),
  })

  if (mine.isError) return <Notice tone="danger">{mine.error.message}</Notice>
  if (mine.isPending) return <p role="status" className="text-ink-3">Cargando…</p>
  if (mine.data === null) {
    return (
      <section className="max-w-[560px]">
        <h1 className="text-[1.6rem] font-semibold">Mi día</h1>
        <p className="mt-2 text-ink-2">Tu usuario todavía no está vinculado a una ficha de profesional. Pedile a Coordinación que lo vincule desde Profesionales.</p>
      </section>
    )
  }

  const mineToday = (appointments.data ?? []).filter((a) => a.professional_id === professionalId)
  const { current: inSession, next, later, attended } = myDayParts(mineToday)
  const dayBlocks = (blocks.data ?? []).flatMap((b) => {
    const span = blockSpanForDay(b.starts_at, b.ends_at, today)
    return span === null ? [] : [{ block: b, span }]
  })
  // "Más tarde": los turnos que siguen y los bloqueos, en orden de hora.
  const laterItems = [
    ...later.map((a) => ({ kind: 'appointment' as const, time: mendozaDateTime(a.starts_at).time, appointment: a })),
    ...dayBlocks.map((b) => ({ kind: 'block' as const, time: b.span.allDay ? '00:00' : b.span.from, block: b.block, span: b.span })),
  ].sort((x, y) => x.time.localeCompare(y.time))
  const total = mineToday.length
  const recentNotes = recent.data?.notes ?? []
  const pending = pendingNotes(
    (recent.data?.attended ?? []).filter((a) => a.status === 'attended'),
    recentNotes,
  )
  const sessionNote = inSession !== null ? (recentNotes.find((n) => n.appointment_id === inSession.id) ?? null) : null
  const write = (a: { id: string; starts_at: string; patient: { id: string } | null; session_type: { name: string } | null }, note: { id: string; body: string } | null) => {
    if (a.patient === null) return
    const local = mendozaDateTime(a.starts_at)
    setWriting({
      appointmentId: a.id,
      patientId: a.patient.id,
      context: `${a.session_type?.name ?? 'Sesión'} del ${formatLongDay(local.date).toLowerCase()}, ${local.time}`,
      noteId: note?.id ?? null,
      body: note?.body ?? '',
    })
  }

  return (
    <section className="mx-auto max-w-[560px]">
      <h1 className="text-[1.6rem] font-semibold">Mi día</h1>
      <p className="text-ink-2">
        {professionalName(mine.data)}
        {mine.data.discipline !== null && ` · ${mine.data.discipline.name}`}
      </p>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="font-semibold">
          {formatShortDay(today)} · {total === 1 ? '1 turno' : `${total} turnos`}
        </p>
        <div className="flex rounded-control bg-sunk p-1 text-[0.88rem]" role="group" aria-label="Ver">
          <span aria-current="page" className="rounded-control bg-surface px-3 py-1.5 font-semibold shadow-card">
            Día
          </span>
          <Link to="/agenda" className="rounded-control px-3 py-1.5 text-ink-2 hover:text-ink">
            Semana
          </Link>
        </div>
      </div>

      {message !== null && (
        <div className="mt-3">
          <Notice tone={message.tone}>{message.text}</Notice>
        </div>
      )}

      {appointments.isError ? (
        <div className="mt-4">
          <Notice tone="danger">{appointments.error.message}</Notice>
        </div>
      ) : appointments.isPending ? (
        <p role="status" className="mt-4 text-ink-3">
          Cargando…
        </p>
      ) : total === 0 && dayBlocks.length === 0 ? (
        <p className="mt-4 rounded-card border border-line bg-surface p-4 text-ink-2 shadow-card">No tenés turnos hoy.</p>
      ) : (
        <div className="mt-4 flex flex-col gap-3">
          {inSession !== null && (
            <article className="rounded-card border border-line bg-surface p-4 shadow-card">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[0.8rem] font-semibold tracking-wide text-primary uppercase">En consulta · {mendozaDateTime(inSession.starts_at).time}</p>
                <span className={`rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold tabular-nums ${toneClasses.brand}`}>{statusTag(inSession, now).text}</span>
              </div>
              <PatientLine appointment={inSession} large onOpen={() => setOpen(inSession)} />
              <div className="mt-3 grid grid-cols-3 gap-2">
                {sessionNote?.signed_at != null ? (
                  <span className={`flex h-12 items-center justify-center rounded-control text-center text-[0.84rem] font-semibold ${toneClasses.ok}`}>Evolución firmada</span>
                ) : (
                  <button
                    type="button"
                    disabled={recent.isPending}
                    onClick={() => write(inSession, sessionNote)}
                    className={`${secondaryButtonClass} h-12`}
                  >
                    {sessionNote !== null ? 'Seguir evolución' : 'Evolución'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={step.isPending}
                  onClick={() => step.mutate({ id: inSession.id, step: 'finish' })}
                  className={`${primaryButtonClass} h-12`}
                >
                  {step.isPending ? 'Guardando…' : 'Finalizar'}
                </button>
                {inSession.patient !== null && (
                  <Link to={`/pacientes/${inSession.patient.id}`} className={`${secondaryButtonClass} flex h-12 items-center justify-center`}>
                    Ver ficha
                  </Link>
                )}
              </div>
            </article>
          )}

          {next !== null && (
            <article className={`rounded-card border bg-surface p-4 shadow-card ${inSession === null ? 'border-primary' : 'border-line'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Siguiente · {mendozaDateTime(next.starts_at).time}</p>
                  <PatientLine appointment={next} large={inSession === null} onOpen={() => setOpen(next)} hideDetails />
                  <p className="text-[0.88rem] text-ink-2">
                    {next.status === 'waiting'
                      ? `Llegó · espera ${minutesBetween(next.arrived_at ?? next.starts_at, now)} min`
                      : next.status === 'confirmed'
                        ? 'Confirmó · todavía no llegó'
                        : 'Sin confirmar · todavía no llegó'}
                  </p>
                </div>
                {next.status === 'waiting' && (
                  <button
                    type="button"
                    disabled={step.isPending}
                    onClick={() => step.mutate({ id: next.id, step: 'start' })}
                    className="h-12 shrink-0 rounded-control bg-primary-soft px-4 font-semibold text-primary hover:ring-1 hover:ring-primary disabled:opacity-70"
                  >
                    Hacer pasar
                  </button>
                )}
              </div>
            </article>
          )}

          {laterItems.length > 0 && (
            <section className="rounded-card border border-line bg-surface shadow-card">
              <h2 className="px-4 pt-3 pb-1 text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Más tarde</h2>
              <ul>
                {laterItems.map((item) =>
                  item.kind === 'appointment' ? (
                    <li key={item.appointment.id} className="border-t border-line first:border-t-0">
                      <button type="button" onClick={() => setOpen(item.appointment)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-sunk">
                        <span className="w-12 shrink-0 font-semibold tabular-nums">{item.time}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.appointment.patient !== null ? displayName(item.appointment.patient) : 'Paciente'}</span>
                          <span className="block truncate text-[0.84rem] text-ink-2">
                            {item.appointment.session_type?.name}
                            {currentPayer(item.appointment) !== null && ` · ${currentPayer(item.appointment)}`}
                          </span>
                        </span>
                        <Tag appointment={item.appointment} now={now} />
                      </button>
                    </li>
                  ) : (
                    <li key={`b-${item.block.id}`} className="flex min-h-14 items-center gap-3 border-t border-line px-4 py-2.5 first:border-t-0">
                      <span className="w-12 shrink-0 font-semibold tabular-nums">{item.span.allDay ? 'Día' : item.span.from}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{item.block.site_id !== null ? `${item.block.site?.name ?? 'Sede'} cerrada` : 'Horario bloqueado'}</span>
                        <span className="block truncate text-[0.84rem] text-ink-2">{item.block.reason}</span>
                      </span>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold ${toneClasses.neutral}`}>Bloqueado</span>
                    </li>
                  ),
                )}
              </ul>
            </section>
          )}

          {attended > 0 && <p className="text-center text-[0.88rem] text-ink-3">{attended === 1 ? 'Atendiste a 1 paciente hoy.' : `Atendiste a ${attended} pacientes hoy.`}</p>}
        </div>
      )}

      {todayGroups.length > 0 && (
        <section className="mt-4 rounded-card border border-line bg-surface shadow-card">
          <h2 className="px-4 pt-3 pb-1 text-[0.8rem] font-semibold tracking-wide text-ink-3 uppercase">Tus grupos de hoy</h2>
          <ul>
            {todayGroups.map((g) => (
              <li key={g.id} className="flex min-h-14 items-center gap-3 border-t border-line px-4 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className="text-[0.84rem] text-ink-3">{scheduleLabel(g.weekday, g.start_time)}</span>
                </span>
                <Link to={`/grupos/${g.id}`} className={`${secondaryButtonClass} inline-flex shrink-0 items-center`}>
                  Tomar asistencia
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {pending.length > 0 && (
        <section className="mt-4 rounded-card border border-warn bg-surface shadow-card">
          <h2 className="px-4 pt-3 text-[0.8rem] font-semibold tracking-wide text-warn uppercase">
            {pending.length === 1 ? 'Falta 1 evolución' : `Faltan ${pending.length} evoluciones`}
          </h2>
          <p className="px-4 pb-1 text-[0.84rem] text-ink-3">Turnos atendidos de los últimos {pendingNotesDays} días sin evolución firmada.</p>
          <ul>
            {pending.map(({ appointment: a, state, noteId }) => {
              const local = mendozaDateTime(a.starts_at)
              const note = noteId !== null ? (recentNotes.find((n) => n.id === noteId) ?? null) : null
              return (
                <li key={a.id} className="flex min-h-14 items-center gap-3 border-t border-line px-4 py-2.5">
                  <span className="w-20 shrink-0 text-[0.88rem] font-semibold tabular-nums">
                    {formatShortDay(local.date)}
                    <span className="block font-normal text-ink-3">{local.time}</span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{a.patient !== null ? displayName(a.patient) : 'Paciente'}</span>
                    <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[0.75rem] font-semibold ${state === 'draft' ? toneClasses.warn : toneClasses.neutral}`}>
                      {state === 'draft' ? 'Borrador sin firmar' : 'Sin escribir'}
                    </span>
                  </span>
                  <button type="button" onClick={() => write(a, note)} className={`${secondaryButtonClass} shrink-0`}>
                    {state === 'draft' ? 'Continuar' : 'Escribir'}
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      <Modal title={writing?.noteId != null ? 'Continuar borrador' : 'Evolución'} open={writing !== null} onClose={() => setWriting(null)}>
        {writing !== null && (
          <NoteEditor
            patientId={writing.patientId}
            context={writing.context}
            appointmentId={writing.appointmentId}
            noteId={writing.noteId}
            initialBody={writing.body}
            onDone={(text) => {
              setWriting(null)
              setMessage({ tone: 'ok', text })
            }}
          />
        )}
      </Modal>

      <Modal title="Turno" open={open !== null} onClose={() => setOpen(null)}>
        {open !== null && (
          <AppointmentDetail
            appointment={summaryOf(open)}
            canAct
            onDone={(text) => {
              setOpen(null)
              setMessage({ tone: 'ok', text })
              refresh()
            }}
          />
        )}
      </Modal>
    </section>
  )
}

interface Writing {
  appointmentId: string
  patientId: string
  context: string
  noteId: string | null
  body: string
}

/** Suma (o resta) días a una fecha AAAA-MM-DD. */
/** Día de la semana ISO (1 = lunes … 7 = domingo) de una fecha AAAA-MM-DD. */
function isoWeekday(isoDate: string): number {
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay()
  return day === 0 ? 7 : day
}

function shiftDate(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

function PatientLine({ appointment: a, large = false, hideDetails = false, onOpen }: { appointment: PanelAppointment; large?: boolean; hideDetails?: boolean; onOpen: () => void }) {
  const payer = currentPayer(a)
  return (
    <button type="button" onClick={onOpen} className="mt-1 block text-left">
      <span className={`block font-semibold hover:underline ${large ? 'text-[1.4rem] leading-tight' : 'text-[1.1rem]'}`}>{a.patient !== null ? displayName(a.patient) : 'Paciente'}</span>
      {!hideDetails && (
        <span className="block text-ink-2">
          {a.session_type?.name}
          {payer !== null && ` · ${payer}`}
        </span>
      )}
    </button>
  )
}

function Tag({ appointment, now }: { appointment: PanelAppointment; now: number }) {
  const tag = statusTag(appointment, now)
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold whitespace-nowrap ${toneClasses[tag.tone]}`}>{tag.text}</span>
}
