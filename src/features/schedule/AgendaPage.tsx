import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass, selectClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, todayInMendoza } from '../patients/patientRules'
import { disciplineColorClass, professionalListName, professionalName, shortTime } from '../professionals/professionalRules'
import { listProfessionals } from '../professionals/professionalsApi'
import { agendaViewerRoles, getAvailability, getDefaultAppointmentMinutes, getMyProfessional, type Slot } from './agendaApi'
import { addDays, appointmentStatusLabels, formatLongDay, formatMinutes, formatShortDay, formatWeekRange, mendozaDateTime, weekDays, weekStart } from './agendaRules'
import { listAppointments, type Appointment, type SeriesResult } from './appointmentsApi'
import { NewAppointmentForm } from './NewAppointmentForm'

/**
 * Agenda semanal de un profesional (flujo 04). Las franjas se calculan en la base a partir de sus
 * horarios y la duración del turno: no hay nada generado de antemano.
 * Dirección, Coordinación, Administración y Recepción eligen el profesional; Profesional ve la suya.
 */
export function AgendaPage() {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const seesAll = current.roles.some((role) => agendaViewerRoles.includes(role.code))
  const today = todayInMendoza()
  const [monday, setMonday] = useState(() => weekStart(today))
  const [chosen, setChosen] = useState('')

  const professionals = useQuery({
    queryKey: ['professionals', current.id],
    enabled: seesAll,
    queryFn: () => listProfessionals(current.id),
  })
  const mine = useQuery({
    queryKey: ['my-professional', current.id, userId],
    enabled: !seesAll && userId !== '',
    queryFn: () => getMyProfessional(current.id, userId),
  })

  const professionalId = seesAll ? chosen || professionals.data?.[0]?.id || '' : mine.data?.id ?? ''
  const selected = seesAll ? professionals.data?.find((p) => p.id === professionalId) : (mine.data ?? undefined)

  return (
    <section>
      <h1 className="text-[1.6rem] font-semibold">Agenda</h1>
      <p className="mt-1 text-ink-2">Los horarios libres de la semana, armados con los horarios de atención de cada profesional.</p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        {seesAll ? (
          <div className="flex w-full max-w-[340px] flex-col gap-1.5">
            <label htmlFor="professional" className="text-[0.84rem] font-semibold">
              Profesional
            </label>
            <select id="professional" value={professionalId} onChange={(e) => setChosen(e.target.value)} className={selectClass}>
              {professionals.isPending && <option value="">Cargando…</option>}
              {professionals.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {professionalListName(p)} ({p.discipline?.name})
                </option>
              ))}
            </select>
          </div>
        ) : (
          mine.data != null && <p className="text-[1.05rem] font-semibold">{professionalName(mine.data)}</p>
        )}
        <WeekPicker monday={monday} today={today} onChange={setMonday} />
      </div>

      <div className="mt-4">
        {seesAll && professionals.isError ? (
          <Notice tone="danger">{professionals.error.message}</Notice>
        ) : seesAll && professionals.data?.length === 0 ? (
          <p className="text-ink-2">
            Todavía no hay profesionales. Cargalos en{' '}
            <Link to="/profesionales" className="font-semibold text-primary underline">
              Profesionales
            </Link>{' '}
            con sus horarios de atención, y la agenda se arma sola.
          </p>
        ) : !seesAll && mine.isError ? (
          <Notice tone="danger">{mine.error.message}</Notice>
        ) : !seesAll && mine.data === null ? (
          <p className="max-w-[560px] text-ink-2">
            Tu usuario todavía no está vinculado a una ficha de profesional. Pedile a Coordinación que lo vincule desde Profesionales.
          </p>
        ) : professionalId === '' ? (
          <p role="status" className="text-ink-3">
            Cargando…
          </p>
        ) : (
          <Week institutionId={current.id} professionalId={professionalId} professionalName={selected !== undefined ? professionalName(selected) : ''} monday={monday} today={today} disciplineCode={selected?.discipline?.code} ownMinutes={selected?.appointment_minutes} seesAll={seesAll} />
        )}
      </div>
    </section>
  )
}

function WeekPicker({ monday, today, onChange }: { monday: string; today: string; onChange: (monday: string) => void }) {
  const thisWeek = weekStart(today)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => onChange(addDays(monday, -7))} aria-label="Semana anterior" className="size-10 rounded-control border border-line bg-surface text-ink hover:bg-sunk">
        ‹
      </button>
      <p className="min-w-[200px] text-center font-semibold" aria-live="polite">
        {formatWeekRange(monday)}
      </p>
      <button type="button" onClick={() => onChange(addDays(monday, 7))} aria-label="Semana siguiente" className="size-10 rounded-control border border-line bg-surface text-ink hover:bg-sunk">
        ›
      </button>
      {monday !== thisWeek && (
        <button type="button" onClick={() => onChange(thisWeek)} className={tertiaryButtonClass}>
          Ir a esta semana
        </button>
      )}
    </div>
  )
}

type Dialog = { kind: 'slot'; slot: Slot } | { kind: 'overbook' } | null

/** Lo que se muestra en un día: horarios libres y turnos dados, en orden de hora. */
type DayItem = { kind: 'free'; time: string; slot: Slot } | { kind: 'taken'; time: string; appointment: Appointment }

function Week(props: {
  institutionId: string
  professionalId: string
  professionalName: string
  monday: string
  today: string
  disciplineCode: string | null | undefined
  ownMinutes: number | null | undefined
  seesAll: boolean
}) {
  const days = weekDays(props.monday)
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [result, setResult] = useState<SeriesResult | null>(null)
  const slots = useQuery({
    queryKey: ['availability', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => getAvailability(props.institutionId, props.professionalId, days[0] as string, days[6] as string),
  })
  const appointments = useQuery({
    queryKey: ['appointments', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => listAppointments(props.institutionId, props.professionalId, days[0] as string, days[6] as string),
  })
  const defaultMinutes = useQuery({
    queryKey: ['default-appointment-minutes', props.institutionId],
    queryFn: () => getDefaultAppointmentMinutes(props.institutionId),
  })

  const booked = (r: SeriesResult) => {
    setDialog(null)
    setResult(r)
    void queryClient.invalidateQueries({ queryKey: ['availability', props.institutionId, props.professionalId] })
    void queryClient.invalidateQueries({ queryKey: ['appointments', props.institutionId, props.professionalId] })
    void queryClient.invalidateQueries({ queryKey: ['care-team', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['patient-appointments', props.institutionId] })
  }

  if (slots.isError) return <Notice tone="danger">{slots.error.message}</Notice>
  if (appointments.isError) return <Notice tone="danger">{appointments.error.message}</Notice>
  if (slots.isPending || appointments.isPending) return <p role="status" className="text-ink-3">Cargando…</p>

  const items = new Map<string, DayItem[]>(days.map((day) => [day, []]))
  for (const slot of slots.data) items.get(slot.slot_date)?.push({ kind: 'free', time: slot.start_time.slice(0, 5), slot })
  for (const a of appointments.data) {
    const local = mendozaDateTime(a.starts_at)
    items.get(local.date)?.push({ kind: 'taken', time: local.time, appointment: a })
  }
  for (const list of items.values()) list.sort((x, y) => x.time.localeCompare(y.time))
  const empty = slots.data.length === 0 && appointments.data.length === 0
  const ownMinutes = props.ownMinutes ?? null

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {defaultMinutes.data !== undefined && (
          <p className="text-[0.84rem] text-ink-3">
            Turnos de {formatMinutes(ownMinutes ?? defaultMinutes.data)}
            {ownMinutes === null ? ', la duración de la clínica.' : props.seesAll ? ', la duración propia de este profesional.' : ', tu duración propia.'}{' '}
            Tocá un horario libre para dar un turno.
          </p>
        )}
        <button type="button" onClick={() => setDialog({ kind: 'overbook' })} className={secondaryButtonClass}>
          Agendar fuera de horario
        </button>
      </div>

      {result !== null && <ResultNotice result={result} onClose={() => setResult(null)} />}

      {empty ? (
        <p className="text-ink-2">
          No tiene horarios de atención ni turnos esta semana.
          {props.seesAll && ' Los horarios se cargan en su ficha, en Profesionales.'}
        </p>
      ) : (
        <div className="grid gap-3 desk:grid-cols-7">
          {days.map((day) => {
            const list = items.get(day) ?? []
            const isToday = day === props.today
            return (
              <section key={day} aria-label={formatLongDay(day)} className={`rounded-card border bg-surface shadow-card ${list.length === 0 ? 'max-desk:hidden' : ''} ${isToday ? 'border-primary' : 'border-line'}`}>
                <h2 className={`border-b border-line px-3 py-2 text-[0.9rem] font-semibold ${isToday ? 'text-primary' : ''}`}>
                  {formatShortDay(day)}
                  {isToday && <span className="ml-1.5 text-[0.76rem] font-semibold">· hoy</span>}
                </h2>
                {list.length === 0 ? (
                  <p className="px-3 py-3 text-[0.84rem] text-ink-3">Sin horarios</p>
                ) : (
                  <ul className="flex flex-col gap-1.5 p-2">
                    {list.map((item) =>
                      item.kind === 'free' ? (
                        <FreeSlot key={`f-${item.time}`} slot={item.slot} disciplineCode={props.disciplineCode} past={day < props.today} onBook={() => setDialog({ kind: 'slot', slot: item.slot })} />
                      ) : (
                        <TakenSlot key={item.appointment.id} appointment={item.appointment} time={item.time} />
                      ),
                    )}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}

      <Modal title={dialog?.kind === 'overbook' ? 'Agendar fuera de horario' : 'Nuevo turno'} open={dialog !== null} onClose={() => setDialog(null)}>
        {dialog !== null && (
          <NewAppointmentForm
            professionalId={props.professionalId}
            professionalName={props.professionalName}
            slot={dialog.kind === 'slot' ? { date: dialog.slot.slot_date, time: dialog.slot.start_time, endTime: dialog.slot.end_time, siteName: dialog.slot.site_name } : null}
            onDone={booked}
          />
        )}
      </Modal>
    </>
  )
}

function ResultNotice({ result, onClose }: { result: SeriesResult; onClose: () => void }) {
  const text = result.created === 1 ? 'Listo, dimos el turno.' : `Listo, dimos ${result.created} turnos.`
  return (
    <div className="mb-3 flex flex-col gap-2">
      <Notice tone="ok">{text}</Notice>
      {result.skipped.length > 0 && (
        <div className="rounded-control bg-warn-soft px-3 py-2.5 text-[0.84rem] text-warn" role="status">
          <p className="font-semibold">
            {result.skipped.length === 1 ? 'Un turno no se pudo dar:' : `${result.skipped.length} turnos no se pudieron dar:`} resolvelos a mano.
          </p>
          <ul className="mt-1 list-disc pl-5">
            {result.skipped.map((s) => {
              const local = mendozaDateTime(s.starts_at)
              return (
                <li key={s.starts_at}>
                  {formatLongDay(local.date)} a las {local.time}: {s.reason}
                </li>
              )
            })}
          </ul>
          <button type="button" onClick={onClose} className="mt-1 font-semibold underline">
            Entendido
          </button>
        </div>
      )}
    </div>
  )
}

function FreeSlot({ slot, disciplineCode, past, onBook }: { slot: Slot; disciplineCode: string | null | undefined; past: boolean; onBook: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onBook}
        disabled={past}
        aria-label={`Dar turno el ${formatLongDay(slot.slot_date)} a las ${shortTime(slot.start_time)}`}
        className="flex w-full rounded-control border border-line bg-surface text-left hover:border-primary hover:bg-primary-soft disabled:opacity-65 disabled:hover:border-line disabled:hover:bg-surface"
      >
        <span aria-hidden="true" className={`w-[3px] shrink-0 rounded-l-control ${disciplineColorClass(disciplineCode)}`} />
        <span className="px-2.5 py-1.5">
          <span className="block font-semibold tabular-nums">
            {shortTime(slot.start_time)} a {shortTime(slot.end_time)}
          </span>
          <span className="block text-[0.76rem] text-ink-3">{slot.site_name} · libre</span>
        </span>
      </button>
    </li>
  )
}

/** Turno dado: fondo naranja suave con franja del estado (docs/diseno.md, tarjetas de turno). */
function TakenSlot({ appointment: a, time }: { appointment: Appointment; time: string }) {
  const end = mendozaDateTime(a.ends_at).time
  return (
    <li className="flex rounded-control bg-primary-soft">
      <span aria-hidden="true" className="w-[3px] shrink-0 rounded-l-control bg-brand" />
      <span className="min-w-0 px-2.5 py-1.5">
        <span className="block font-semibold tabular-nums">
          {time} a {end}
        </span>
        <span className="block truncate text-[0.84rem]">
          {a.patient !== null ? (
            <Link to={`/pacientes/${a.patient.id}`} className="font-semibold text-primary hover:underline">
              {displayName(a.patient)}
            </Link>
          ) : (
            'Paciente'
          )}
        </span>
        <span className="block text-[0.76rem] text-ink-2">
          {a.session_type?.name}
          {a.series_id !== null && ' · se repite'}
        </span>
        {a.is_overbook && (
          <span className="mt-1 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[0.72rem] font-semibold text-warn">Sobreturno</span>
        )}
        <span className="sr-only"> · {appointmentStatusLabels[a.status]}</span>
      </span>
    </li>
  )
}
