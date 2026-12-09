import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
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
import { addDays, appointmentStatusLabels, blockDescription, blockSpanForDay, formatLongDay, formatMinutes, formatShortDay, formatWeekRange, mendozaDateTime, rangesOverlap, weekDays, weekStart } from './agendaRules'
import { AffectedList, AppointmentDetail, BlockForm, type AppointmentSummary } from './AppointmentActions'
import { listAppointments, type Appointment, type SeriesResult } from './appointmentsApi'
import { agendaManagerRoles, listBlocks, listHolidays, removeBlock, type AffectedAppointment, type AgendaBlock } from './blocksApi'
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

type Dialog =
  | { kind: 'slot'; slot: Slot }
  | { kind: 'overbook' }
  | { kind: 'appointment'; appointment: AppointmentSummary }
  | { kind: 'block' }
  | { kind: 'blockDetail'; block: AgendaBlock }
  | null

type PageNotice = { kind: 'series'; result: SeriesResult } | { kind: 'affected'; affected: AffectedAppointment[] } | { kind: 'ok'; text: string } | null

/** Lo que se muestra en un día: horarios libres, turnos dados y bloqueos, en orden de hora. */
type DayItem =
  | { kind: 'free'; time: string; slot: Slot }
  | { kind: 'taken'; time: string; appointment: Appointment }
  | { kind: 'block'; time: string; block: AgendaBlock; span: { from: string; to: string; allDay: boolean } }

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
  const first = days[0] as string
  const last = days[6] as string
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<PageNotice>(null)
  const canManageSites = current.roles.some((role) => agendaManagerRoles.includes(role.code))
  const slots = useQuery({
    queryKey: ['availability', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => getAvailability(props.institutionId, props.professionalId, first, last),
  })
  const appointments = useQuery({
    queryKey: ['appointments', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => listAppointments(props.institutionId, props.professionalId, first, last),
  })
  const holidays = useQuery({
    queryKey: ['holidays', props.institutionId, first, last],
    placeholderData: keepPreviousData,
    queryFn: () => listHolidays(props.institutionId, first, last),
  })
  const blocks = useQuery({
    queryKey: ['blocks', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => listBlocks(props.institutionId, { professionalId: props.professionalId }, first, last),
  })
  const defaultMinutes = useQuery({
    queryKey: ['default-appointment-minutes', props.institutionId],
    queryFn: () => getDefaultAppointmentMinutes(props.institutionId),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['availability', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['availability-day', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['appointments', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['blocks', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['care-team', props.institutionId] })
    void queryClient.invalidateQueries({ queryKey: ['patient-appointments', props.institutionId] })
  }
  const finish = (next: PageNotice) => {
    setDialog(null)
    setNotice(next)
    refresh()
  }

  if (slots.isError) return <Notice tone="danger">{slots.error.message}</Notice>
  if (appointments.isError) return <Notice tone="danger">{appointments.error.message}</Notice>
  if (holidays.isError) return <Notice tone="danger">{holidays.error.message}</Notice>
  if (blocks.isError) return <Notice tone="danger">{blocks.error.message}</Notice>
  if (slots.isPending || appointments.isPending || holidays.isPending || blocks.isPending) return <p role="status" className="text-ink-3">Cargando…</p>

  const holidayByDay = new Map(holidays.data.map((h) => [h.holiday_date, h]))
  const items = new Map<string, DayItem[]>(days.map((day) => [day, []]))
  for (const slot of slots.data) items.get(slot.slot_date)?.push({ kind: 'free', time: slot.start_time.slice(0, 5), slot })
  for (const a of appointments.data) {
    const local = mendozaDateTime(a.starts_at)
    items.get(local.date)?.push({ kind: 'taken', time: local.time, appointment: a })
  }
  for (const block of blocks.data) {
    for (const day of days) {
      const span = blockSpanForDay(block.starts_at, block.ends_at, day)
      if (span !== null) items.get(day)?.push({ kind: 'block', time: span.from, block, span })
    }
  }
  for (const list of items.values()) list.sort((x, y) => x.time.localeCompare(y.time))
  const empty = [...items.values()].every((list) => list.length === 0) && holidays.data.length === 0
  const ownMinutes = props.ownMinutes ?? null

  /** Por qué un turno dado ya no debería estar ahí: feriado o bloqueo cargado después. */
  const conflictOf = (a: Appointment): string | undefined => {
    const holiday = holidayByDay.get(mendozaDateTime(a.starts_at).date)
    if (holiday !== undefined) return `Ese día es feriado (${holiday.name}).`
    const block = blocks.data.find((b) => (b.professional_id !== null || b.site_id === a.site?.id) && rangesOverlap(a.starts_at, a.ends_at, b.starts_at, b.ends_at))
    if (block === undefined) return undefined
    return block.professional_id !== null ? `Cae en un horario bloqueado (${block.reason}).` : `La sede está cerrada (${block.reason}).`
  }
  const summary = (a: Appointment): AppointmentSummary => ({
    id: a.id,
    professionalId: a.professional_id,
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    status: a.status,
    isOverbook: a.is_overbook,
    patientId: a.patient?.id ?? null,
    patientName: a.patient !== null ? displayName(a.patient) : 'Paciente',
    professionalName: props.professionalName,
    sessionTypeName: a.session_type?.name ?? '',
    siteName: a.site?.name ?? '',
    conflict: conflictOf(a),
    noShowBySystem: a.no_show_by_system,
    noShowCorrectedAt: a.no_show_corrected_at,
    noShowCorrectionReason: a.no_show_correction_reason,
  })

  const dialogTitle =
    dialog?.kind === 'overbook' ? 'Agendar fuera de horario' : dialog?.kind === 'appointment' ? 'Turno' : dialog?.kind === 'block' ? 'Bloquear horario' : dialog?.kind === 'blockDetail' ? 'Horario bloqueado' : 'Nuevo turno'

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {defaultMinutes.data !== undefined && (
          <p className="text-[0.84rem] text-ink-3">
            Turnos de {formatMinutes(ownMinutes ?? defaultMinutes.data)}
            {ownMinutes === null ? ', la duración de la clínica.' : props.seesAll ? ', la duración propia de este profesional.' : ', tu duración propia.'}{' '}
            Tocá un horario libre para dar un turno, o un turno para cancelarlo o reprogramarlo.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setDialog({ kind: 'block' })} className={secondaryButtonClass}>
            Bloquear horario
          </button>
          <button type="button" onClick={() => setDialog({ kind: 'overbook' })} className={secondaryButtonClass}>
            Agendar fuera de horario
          </button>
        </div>
      </div>

      {notice?.kind === 'series' && <ResultNotice result={notice.result} onClose={() => setNotice(null)} />}
      {notice?.kind === 'affected' && (
        <div className="mb-3">
          <AffectedList affected={notice.affected} where="en el horario bloqueado" />
        </div>
      )}
      {notice?.kind === 'ok' && (
        <div className="mb-3">
          <Notice tone="ok">{notice.text}</Notice>
        </div>
      )}

      {empty ? (
        <p className="text-ink-2">
          No tiene horarios de atención ni turnos esta semana.
          {props.seesAll && ' Los horarios se cargan en su ficha, en Profesionales.'}
        </p>
      ) : (
        <div className="grid gap-3 desk:grid-cols-7">
          {days.map((day) => {
            const list = items.get(day) ?? []
            const holiday = holidayByDay.get(day)
            const isToday = day === props.today
            return (
              <section key={day} aria-label={formatLongDay(day)} className={`rounded-card border bg-surface shadow-card ${list.length === 0 && holiday === undefined ? 'max-desk:hidden' : ''} ${isToday ? 'border-primary' : 'border-line'}`}>
                <h2 className={`border-b border-line px-3 py-2 text-[0.9rem] font-semibold ${isToday ? 'text-primary' : ''}`}>
                  {formatShortDay(day)}
                  {isToday && <span className="ml-1.5 text-[0.76rem] font-semibold">· hoy</span>}
                </h2>
                {holiday !== undefined && (
                  <p className="mx-2 mt-2 rounded-control bg-sunk px-2.5 py-1.5 text-[0.8rem] text-ink-2">
                    <span className="font-semibold text-ink">Feriado</span> · {holiday.name}
                  </p>
                )}
                {list.length === 0 ? (
                  holiday === undefined && <p className="px-3 py-3 text-[0.84rem] text-ink-3">Sin horarios</p>
                ) : (
                  <ul className="flex flex-col gap-1.5 p-2">
                    {list.map((item) =>
                      item.kind === 'free' ? (
                        <FreeSlot key={`f-${item.time}`} slot={item.slot} disciplineCode={props.disciplineCode} past={day < props.today} onBook={() => setDialog({ kind: 'slot', slot: item.slot })} />
                      ) : item.kind === 'taken' ? (
                        <TakenSlot key={item.appointment.id} appointment={item.appointment} time={item.time} conflict={conflictOf(item.appointment)} onOpen={() => setDialog({ kind: 'appointment', appointment: summary(item.appointment) })} />
                      ) : (
                        <BlockSlot key={`b-${item.block.id}`} block={item.block} span={item.span} onOpen={() => setDialog({ kind: 'blockDetail', block: item.block })} />
                      ),
                    )}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}

      <Modal title={dialogTitle} open={dialog !== null} onClose={() => setDialog(null)}>
        {(dialog?.kind === 'slot' || dialog?.kind === 'overbook') && (
          <NewAppointmentForm
            professionalId={props.professionalId}
            professionalName={props.professionalName}
            slot={dialog.kind === 'slot' ? { date: dialog.slot.slot_date, time: dialog.slot.start_time, endTime: dialog.slot.end_time, siteName: dialog.slot.site_name } : null}
            onDone={(result) => finish({ kind: 'series', result })}
          />
        )}
        {dialog?.kind === 'appointment' && <AppointmentDetail appointment={dialog.appointment} canAct onDone={(text) => finish({ kind: 'ok', text })} />}
        {dialog?.kind === 'block' && <BlockForm professionalId={props.professionalId} who={props.professionalName} onDone={(affected) => finish({ kind: 'affected', affected })} />}
        {dialog?.kind === 'blockDetail' && (
          <BlockDetail block={dialog.block} canRemove={dialog.block.professional_id !== null || canManageSites} onDone={(text) => finish({ kind: 'ok', text })} />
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

/** Turno dado: fondo naranja suave con franja del estado (docs/diseno.md, tarjetas de turno). Se toca para ver el detalle. */
function TakenSlot({ appointment: a, time, conflict, onOpen }: { appointment: Appointment; time: string; conflict: string | undefined; onOpen: () => void }) {
  const end = mendozaDateTime(a.ends_at).time
  const patient = a.patient !== null ? displayName(a.patient) : 'Paciente'
  return (
    <li>
      <button type="button" onClick={onOpen} aria-label={`Turno de ${patient} a las ${time}. Ver detalle`} className="flex w-full rounded-control bg-primary-soft text-left hover:ring-1 hover:ring-primary">
        <span aria-hidden="true" className="w-[3px] shrink-0 rounded-l-control bg-brand" />
        <span className="min-w-0 px-2.5 py-1.5">
          <span className="block font-semibold tabular-nums">
            {time} a {end}
          </span>
          <span className="block truncate text-[0.84rem] font-semibold">{patient}</span>
          <span className="block text-[0.76rem] text-ink-2">
            {a.session_type?.name}
            {a.series_id !== null && ' · se repite'}
          </span>
          {a.is_overbook && <span className="mt-1 mr-1 inline-block rounded-full bg-warn-soft px-2 py-0.5 text-[0.72rem] font-semibold text-warn">Sobreturno</span>}
          {conflict !== undefined && <span className="mt-1 inline-block rounded-full bg-danger-soft px-2 py-0.5 text-[0.72rem] font-semibold text-danger">Revisar</span>}
          <span className="sr-only"> · {appointmentStatusLabels[a.status]}</span>
        </span>
      </button>
    </li>
  )
}

/** Horario bloqueado: gris, con el motivo. Los de sede dicen qué sede está cerrada. */
function BlockSlot({ block, span, onOpen }: { block: AgendaBlock; span: { from: string; to: string; allDay: boolean }; onOpen: () => void }) {
  const title = block.site_id !== null ? `${block.site?.name ?? 'Sede'} cerrada` : 'Bloqueado'
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full rounded-control bg-sunk text-left hover:ring-1 hover:ring-line">
        <span aria-hidden="true" className="w-[3px] shrink-0 rounded-l-control bg-ink-3" />
        <span className="min-w-0 px-2.5 py-1.5">
          <span className="block font-semibold tabular-nums">{span.allDay ? 'Todo el día' : `${span.from} a ${span.to}`}</span>
          <span className="block text-[0.84rem] font-semibold text-ink-2">{title}</span>
          <span className="block truncate text-[0.76rem] text-ink-3">{block.reason}</span>
        </span>
      </button>
    </li>
  )
}

function BlockDetail({ block, canRemove, onDone }: { block: AgendaBlock; canRemove: boolean; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => removeBlock(current.id, block.id), onSuccess: () => onDone('Listo, quitamos el bloqueo.') })
  return (
    <div className="flex flex-col gap-4">
      <p>
        <strong className="font-semibold">{block.site_id !== null ? `${block.site?.name ?? 'Sede'} cerrada` : 'Agenda bloqueada'}</strong>
        <span className="block text-ink-2">{blockDescription(block)}</span>
      </p>
      {!canRemove && <p className="text-[0.84rem] text-ink-3">Los cierres de sede los quitan Dirección, Coordinación, Administración o Recepción.</p>}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      {canRemove && (
        <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={`${secondaryButtonClass} self-end`}>
          {mutation.isPending ? 'Quitando…' : 'Quitar bloqueo'}
        </button>
      )}
    </div>
  )
}
