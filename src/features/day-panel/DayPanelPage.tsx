import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Modal } from '../../components/Modal'
import { authorizationAlerts } from '../authorizations/authorizationsApi'
import { authorizationManagerRoles } from '../authorizations/authorizationRules'
import { inpatientAlerts } from '../inpatient/inpatientApi'
import { inpatientAlertItems, inpatientAlertRoles } from '../inpatient/inpatientRules'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass, selectClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, todayInMendoza } from '../patients/patientRules'
import { disciplineColorClass, professionalName, shortTime } from '../professionals/professionalRules'
import { listProfessionals, listSites } from '../professionals/professionalsApi'
import { agendaViewerRoles, getAvailability, getMyProfessional } from '../schedule/agendaApi'
import { addDays, formatLongDay, formatShortDay, mendozaDateTime } from '../schedule/agendaRules'
import { AffectedList, AppointmentDetail, BlockForm } from '../schedule/AppointmentActions'
import { agendaManagerRoles, type AffectedAppointment } from '../schedule/blocksApi'
import { NewAppointmentForm } from '../schedule/NewAppointmentForm'
import type { SeriesResult } from '../schedule/appointmentsApi'
import { advanceAppointment, currentPayer, listDayAppointments, undoAppointmentStep, type PanelAppointment, type Step } from './dayPanelApi'
import {
  confirmationChannels,
  countBy,
  matchesSearch,
  groupAppointments,
  groupTitles,
  matchesFilter,
  pendingNoShows,
  professionalsToday,
  rowAction,
  statusTag,
  undoLabel,
  type Filter,
} from './dayPanelRules'
import { summaryOf } from './summary'
import { toneClasses } from './tones'

const chips: { filter: Filter; label: string }[] = [
  { filter: 'all', label: 'Todos' },
  { filter: 'waiting', label: 'Esperando' },
  { filter: 'upcoming', label: 'Por llegar' },
  { filter: 'in_progress', label: 'En consulta' },
  { filter: 'attended', label: 'Atendidos' },
]

type Dialog = { kind: 'appointment'; appointment: PanelAppointment } | { kind: 'book' } | { kind: 'block' } | null

/**
 * Panel de turnos (flujo 05, docs/pantallas/panel-del-dia.md): quién está en el edificio, quién llega
 * y qué hay que resolver hoy. Es el inicio de Recepción y Administración.
 */
export function DayPanelPage() {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const queryClient = useQueryClient()
  const today = todayInMendoza()
  const [date, setDate] = useState(today)
  const [filter, setFilter] = useState<Filter>('all')
  const [professionalFilter, setProfessionalFilter] = useState('')
  const [siteFilter, setSiteFilter] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [message, setMessage] = useState<{ text: string; affected?: AffectedAppointment[] } | null>(null)
  const [rowError, setRowError] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())

  // La espera se recalcula cada medio minuto; los turnos se vuelven a leer cada minuto.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])

  const seesAll = current.roles.some((role) => agendaViewerRoles.includes(role.code))
  const canArrive = current.roles.some((role) => agendaManagerRoles.includes(role.code))
  const appointments = useQuery({
    queryKey: ['day-panel', current.id, date],
    refetchInterval: 60_000,
    queryFn: () => listDayAppointments(current.id, date),
  })
  const sites = useQuery({ queryKey: ['sites', current.id], queryFn: () => listSites(current.id) })
  const mine = useQuery({
    queryKey: ['my-professional', current.id, userId],
    enabled: !seesAll && userId !== '',
    queryFn: () => getMyProfessional(current.id, userId),
  })

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['day-panel', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['appointments', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['availability', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['patient-appointments', current.id] })
  }
  const step = useMutation({
    mutationFn: (v: { id: string; step: Step }) => advanceAppointment(current.id, v.id, v.step),
    onSuccess: () => {
      setRowError(null)
      refresh()
    },
    onError: (error) => setRowError(error.message),
  })
  const finish = (text: string, affected?: AffectedAppointment[]) => {
    setDialog(null)
    setMessage(affected === undefined ? { text } : { text, affected })
    refresh()
  }

  // Profesional: solo su agenda. Los demás, todo lo que RLS deja ver.
  const ownId = seesAll ? null : (mine.data?.id ?? '')
  const ownName = mine.data != null ? professionalName(mine.data) : ''
  const all = (appointments.data ?? []).filter((a) => ownId === null || a.professional_id === ownId)
  const visible = all.filter((a) => (professionalFilter === '' || a.professional_id === professionalFilter) && (siteFilter === '' || a.site?.id === siteFilter))
  const groups = groupAppointments(visible, filter, now)
  const professionals = new Map(all.map((a) => [a.professional_id, a.professional]))
  const isToday = date === today
  const canActOn = (a: PanelAppointment) => seesAll || (a.professional?.user_id != null && a.professional.user_id === userId)
  const siteName = siteFilter === '' ? (sites.data?.length === 1 ? sites.data[0]?.name : 'Todas las sedes') : sites.data?.find((s) => s.id === siteFilter)?.name
  const unconfirmed = countBy(visible, 'unconfirmed', now)
  const overdue = isToday ? pendingNoShows(visible, now) : 0
  const seesInpatient = current.modules.includes('inpatient') && current.roles.some((r) => inpatientAlertRoles.includes(r.code))
  const inpatient = useQuery({ queryKey: ['inpatient-alerts', current.id], enabled: seesInpatient, queryFn: () => inpatientAlerts(current.id) })
  const inpatientItems = seesInpatient && inpatient.data != null ? inpatientAlertItems(inpatient.data) : []

  const counters: { filter: Filter; count: number; label: string; attention: boolean }[] = [
    { filter: 'waiting', count: countBy(visible, 'waiting', now), label: 'en sala de espera', attention: false },
    { filter: 'long_wait', count: countBy(visible, 'long_wait', now), label: 'espera más de 15 minutos', attention: true },
    { filter: 'unconfirmed', count: unconfirmed, label: 'turnos sin confirmar', attention: true },
  ]

  const notices = (
    <>
      {message !== null && (
        <div className="mt-4 flex flex-col gap-2">
          <Notice tone="ok">{message.text}</Notice>
          {message.affected !== undefined && message.affected.length > 0 && <AffectedList affected={message.affected} where="en el horario bloqueado" />}
        </div>
      )}
      {rowError !== null && (
        <div className="mt-4">
          <Notice tone="danger">{rowError}</Notice>
        </div>
      )}
    </>
  )

  return (
    <section>
      <WaitingRoom
        list={visible}
        loading={appointments.isPending}
        error={appointments.isError ? appointments.error.message : null}
        now={now}
        title={`${siteName !== undefined ? `${siteName} · ` : ''}${formatShortDay(date)}`}
        isToday={isToday}
        onToday={() => setDate(today)}
        canArrive={canArrive}
        canActOn={canActOn}
        busyId={step.isPending ? step.variables.id : null}
        onStep={(id, s) => step.mutate({ id, step: s })}
        onOpen={(a) => setDialog({ kind: 'appointment', appointment: a })}
        onBook={() => setDialog({ kind: 'book' })}
        notices={notices}
      />
      <div className="max-desk:hidden">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Panel de turnos</h1>
          <p className="mt-1 text-ink-2">
            {formatLongDay(date)}
            {siteName !== undefined && ` · ${siteName}`} · {visible.length === 1 ? '1 turno' : `${visible.length} turnos`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label="Día anterior" className="size-10 rounded-control border border-line bg-surface hover:bg-sunk">
            ‹
          </button>
          <button type="button" onClick={() => setDate(today)} disabled={isToday} className={`${secondaryButtonClass} h-10`}>
            Hoy
          </button>
          <button type="button" onClick={() => setDate(addDays(date, 1))} aria-label="Día siguiente" className="size-10 rounded-control border border-line bg-surface hover:bg-sunk">
            ›
          </button>
          <button type="button" onClick={() => setDialog({ kind: 'block' })} className={`${secondaryButtonClass} h-10`}>
            Bloquear horario
          </button>
          <button type="button" onClick={() => setDialog({ kind: 'book' })} className={`${primaryButtonClass} px-4`}>
            Nuevo turno
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {counters.map((c) => {
          const active = filter === c.filter
          return (
            <button
              key={c.filter}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? 'all' : c.filter)}
              className={`rounded-card border-2 bg-surface px-4 py-3 text-left shadow-card ${active ? 'border-brand' : 'border-transparent'}`}
            >
              <span className={`block text-[1.8rem] leading-tight font-semibold tabular-nums ${c.attention && c.count > 0 ? 'text-warn' : ''}`}>{c.count}</span>
              <span className="text-[0.9rem] text-ink-2">{c.label}</span>
            </button>
          )
        })}
        <AuthorizationCounter />
      </div>

      {notices}

      <div className="mt-4 grid items-start gap-4 desk:grid-cols-[1fr_300px]">
        <div className="rounded-card border border-line bg-surface shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
            <div className="flex flex-wrap gap-2">
              {chips.map((chip) => {
                const active = filter === chip.filter
                return (
                  <button
                    key={chip.filter}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(chip.filter)}
                    className={`h-9 rounded-control border px-3 text-[0.88rem] font-semibold ${active ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface hover:bg-sunk'}`}
                  >
                    {chip.label} · {chip.filter === 'all' ? countBy(visible, 'all', now) + countBy(visible, 'attended', now) : countBy(visible, chip.filter, now)}
                  </button>
                )
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              {(sites.data?.length ?? 0) > 1 && (
                <select aria-label="Sede" value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="h-9 rounded-control border border-line bg-surface px-2 text-[0.88rem] text-ink">
                  <option value="">Todas las sedes</option>
                  {sites.data?.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              )}
              {seesAll && (
                <select aria-label="Profesional" value={professionalFilter} onChange={(e) => setProfessionalFilter(e.target.value)} className="h-9 rounded-control border border-line bg-surface px-2 text-[0.88rem] text-ink">
                  <option value="">Profesionales</option>
                  {[...professionals.entries()].map(([id, p]) => (
                    <option key={id} value={id}>
                      {p !== null ? professionalName(p) : 'Profesional'}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {appointments.isError ? (
            <div className="p-4">
              <Notice tone="danger">{appointments.error.message}</Notice>
            </div>
          ) : appointments.isPending ? (
            <p role="status" className="p-4 text-ink-3">
              Cargando…
            </p>
          ) : groups.length === 0 ? (
            <p className="p-4 text-ink-2">{all.length === 0 ? 'No hay turnos este día.' : 'No hay turnos con este filtro.'}</p>
          ) : (
            <table className="w-full text-left">
              <thead className="text-[0.84rem] text-ink-3 max-desk:sr-only">
                <tr>
                  <th className="px-4 py-2 font-normal">Hora</th>
                  <th className="px-2 py-2 font-normal">Paciente</th>
                  <th className="px-2 py-2 font-normal">Cobertura</th>
                  <th className="px-2 py-2 font-normal">Profesional</th>
                  <th className="px-2 py-2 font-normal">Estado</th>
                  <th className="px-4 py-2 font-normal">
                    <span className="sr-only">Acción</span>
                  </th>
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.key}>
                  <tr>
                    <th colSpan={6} scope="colgroup" className="bg-sunk px-4 py-2 text-[0.8rem] font-semibold tracking-wide text-ink-2 uppercase">
                      {groupTitles[group.key]} <span className="ml-1">{group.items.length}</span>
                    </th>
                  </tr>
                  {group.items.map((a) => (
                    <Row
                      key={a.id}
                      appointment={a}
                      now={now}
                      action={isToday && canActOn(a) ? rowAction(a.status) : null}
                      canArrive={canArrive}
                      busy={step.isPending && step.variables.id === a.id}
                      onStep={(s) => step.mutate({ id: a.id, step: s })}
                      onOpen={() => setDialog({ kind: 'appointment', appointment: a })}
                    />
                  ))}
                </tbody>
              ))}
            </table>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sunk px-4 py-3 text-[0.88rem]">
            <span className="text-ink-2">Atendidos · {countBy(visible, 'attended', now)}</span>
            {filter !== 'attended' && countBy(visible, 'attended', now) > 0 && (
              <button type="button" onClick={() => setFilter('attended')} className="font-semibold text-primary hover:underline">
                Ver atendidos
              </button>
            )}
          </div>
        </div>

        <aside className="flex flex-col gap-4">
          <section className="rounded-card border border-line bg-surface shadow-card">
            <header className="flex items-baseline justify-between border-b border-line px-4 py-3">
              <h2 className="text-[1.05rem] font-semibold">Profesionales hoy</h2>
              <span className="text-[0.84rem] text-ink-3">{professionals.size === 1 ? '1 atiende' : `${professionals.size} atienden`}</span>
            </header>
            {professionals.size === 0 ? (
              <p className="px-4 py-3 text-[0.88rem] text-ink-2">Nadie tiene turnos este día.</p>
            ) : (
              <ul>
                {professionalsToday(visible, now, (instant) => mendozaDateTime(instant).time).map((p) => {
                  const pro = professionals.get(p.professionalId)
                  return (
                    <li key={p.professionalId} className="border-b border-line px-4 py-3 last:border-b-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="flex items-start gap-2">
                          <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${disciplineColorClass(pro?.discipline?.code)}`} />
                          <span>
                            <span className="block font-semibold">{pro != null ? professionalName(pro) : 'Profesional'}</span>
                            <span className="block text-[0.8rem] text-ink-3">{pro?.discipline?.name}</span>
                          </span>
                        </span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[0.76rem] font-semibold ${toneClasses[p.state.tone]}`}>{p.state.text}</span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
                          <span className="block h-full bg-brand" style={{ width: `${p.total === 0 ? 0 : (100 * p.attended) / p.total}%` }} />
                        </span>
                        <span className="text-[0.8rem] text-ink-3 tabular-nums">
                          {p.attended} de {p.total} turnos
                        </span>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="rounded-card border border-line bg-surface shadow-card">
            <header className="border-b border-line px-4 py-3">
              <h2 className="text-[1.05rem] font-semibold">Para resolver hoy</h2>
            </header>
            {unconfirmed === 0 && overdue === 0 && inpatientItems.length === 0 ? (
              <p className="px-4 py-3 text-[0.88rem] text-ink-2">Nada pendiente por ahora.</p>
            ) : (
              <ul>
                {unconfirmed > 0 && (
                  <li className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => setFilter('unconfirmed')} className="w-full px-4 py-3 text-left hover:bg-sunk">
                      <span className="block font-semibold">{unconfirmed === 1 ? '1 turno sin confirmar' : `${unconfirmed} turnos sin confirmar`}</span>
                      <span className="block text-[0.8rem] text-ink-3">Confirmalos por teléfono desde cada turno</span>
                    </button>
                  </li>
                )}
                {overdue > 0 && (
                  <li className="border-b border-line last:border-b-0">
                    <button type="button" onClick={() => setFilter('upcoming')} className="w-full px-4 py-3 text-left hover:bg-sunk">
                      <span className="block font-semibold">{overdue === 1 ? '1 turno ya terminó sin llegada' : `${overdue} turnos ya terminaron sin llegada`}</span>
                      <span className="block text-[0.8rem] text-ink-3">Marcá la llegada o el ausente</span>
                    </button>
                  </li>
                )}
                {inpatientItems.map((item) => (
                  <li key={item.title} className="border-b border-line last:border-b-0">
                    <Link to="/internacion" className="block px-4 py-3 hover:bg-sunk">
                      <span className={`block font-semibold ${item.tone === 'danger' ? 'text-danger' : 'text-warn'}`}>{item.title}</span>
                      <span className="block text-[0.8rem] text-ink-3">{item.hint}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      </div>

      <Modal title={dialog?.kind === 'book' ? 'Nuevo turno' : dialog?.kind === 'block' ? 'Bloquear horario' : 'Turno'} open={dialog !== null} onClose={() => setDialog(null)}>
        {dialog?.kind === 'appointment' && (
          <AppointmentDetail
            appointment={summaryOf(dialog.appointment)}
            canAct={canActOn(dialog.appointment)}
            onDone={(text) => finish(text)}
            extraActions={
              isToday && canActOn(dialog.appointment) ? <DayActions appointment={dialog.appointment} now={now} canArrive={canArrive} onDone={(text) => finish(text)} /> : undefined
            }
          />
        )}
        {dialog?.kind === 'book' && <QuickBook date={date >= today ? date : today} ownId={ownId} ownName={ownName} onDone={(r) => finish(r.created === 1 ? 'Listo, dimos el turno.' : `Listo, dimos ${r.created} turnos.`)} />}
        {dialog?.kind === 'block' && <QuickBlock ownId={ownId} ownName={ownName} onDone={(affected) => finish('Listo, bloqueamos el horario.', affected)} />}
      </Modal>
    </section>
  )
}


const actionLabels: Record<'arrive' | 'start' | 'finish', string> = { arrive: 'Marcar llegada', start: 'Hacer pasar', finish: 'Finalizar' }

function Row(props: {
  appointment: PanelAppointment
  now: number
  action: 'arrive' | 'start' | 'finish' | null
  canArrive: boolean
  busy: boolean
  onStep: (step: Step) => void
  onOpen: () => void
}) {
  const a = props.appointment
  const tag = statusTag(a, props.now)
  const patient = a.patient !== null ? displayName(a.patient) : 'Paciente'
  const payer = currentPayer(a)
  const action = props.action === 'arrive' && !props.canArrive ? null : props.action
  return (
    <tr className="border-t border-line max-desk:flex max-desk:flex-wrap max-desk:items-center max-desk:gap-x-3 max-desk:px-4 max-desk:py-2">
      <td className="px-4 py-3 font-semibold tabular-nums max-desk:p-0">{mendozaDateTime(a.starts_at).time}</td>
      <td className="px-2 py-3 max-desk:p-0">
        <button type="button" onClick={props.onOpen} className="text-left">
          <span className="block font-semibold hover:underline">{patient}</span>
          <span className="block text-[0.84rem] text-ink-2">{a.session_type?.name}</span>
        </button>
      </td>
      <td className="px-2 py-3 text-[0.9rem] max-desk:p-0">{payer ?? <span className="text-ink-3">Sin cobertura cargada</span>}</td>
      <td className="px-2 py-3 text-[0.9rem] max-desk:p-0">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${disciplineColorClass(a.professional?.discipline?.code)}`} />
          {a.professional !== null ? professionalName(a.professional) : ''}
        </span>
      </td>
      <td className="px-2 py-3 max-desk:p-0">
        <span className={`inline-block rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold whitespace-nowrap tabular-nums ${toneClasses[tag.tone]}`}>{tag.text}</span>
      </td>
      <td className="px-4 py-3 text-right max-desk:ml-auto max-desk:p-0">
        {action !== null && (
          <button
            type="button"
            disabled={props.busy}
            onClick={() => props.onStep(action)}
            className={
              action === 'start'
                ? 'h-9 rounded-control bg-primary-soft px-3 text-[0.88rem] font-semibold text-primary hover:ring-1 hover:ring-primary disabled:opacity-70'
                : `${secondaryButtonClass} disabled:opacity-70`
            }
          >
            {props.busy ? 'Guardando…' : actionLabels[action]}
          </button>
        )}
      </td>
    </tr>
  )
}

/** Acciones del día dentro del detalle: confirmar, marcar ausente y deshacer el último paso. */
function DayActions({ appointment: a, now, canArrive, onDone }: { appointment: PanelAppointment; now: number; canArrive: boolean; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [mode, setMode] = useState<'buttons' | 'confirm' | 'undo'>('buttons')
  const [via, setVia] = useState<string>('phone')
  const [reason, setReason] = useState('')
  const advance = useMutation({
    mutationFn: (v: { step: Step; via?: string }) => advanceAppointment(current.id, a.id, v.step, v.via),
    onSuccess: (_, v) => onDone(v.step === 'confirm' ? 'Listo, el turno quedó confirmado.' : 'Listo, el turno quedó como ausente.'),
  })
  const undo = useMutation({ mutationFn: () => undoAppointmentStep(current.id, a.id, reason), onSuccess: () => onDone('Listo, deshicimos el último paso.') })
  const undoText = undoLabel(a.status)
  // La llegada la deshace quien la puede marcar (la base lo vuelve a controlar).
  const canUndo = undoText !== null && (a.status !== 'waiting' || canArrive)
  const canNoShow = (a.status === 'scheduled' || a.status === 'confirmed') && Date.parse(a.starts_at) <= now
  const error = advance.error ?? undo.error

  if (mode === 'confirm') {
    return (
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[0.84rem] font-semibold">¿Cómo confirmó?</legend>
          {confirmationChannels.map((c) => (
            <label key={c.value} className="flex items-center gap-2">
              <input type="radio" name="via" value={c.value} checked={via === c.value} onChange={() => setVia(c.value)} /> {c.label}
            </label>
          ))}
        </fieldset>
        {error !== null && <Notice tone="danger">{error.message}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setMode('buttons')} className={tertiaryButtonClass}>
            Volver
          </button>
          <button type="button" disabled={advance.isPending} onClick={() => advance.mutate({ step: 'confirm', via })} className={`${primaryButtonClass} px-4`}>
            {advance.isPending ? 'Guardando…' : 'Confirmar turno'}
          </button>
        </div>
      </div>
    )
  }

  if (mode === 'undo') {
    return (
      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="undoReason" className="text-[0.84rem] font-semibold">
            ¿Por qué se deshace?
          </label>
          <textarea id="undoReason" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-control border border-line bg-surface px-3 py-2 text-ink" />
        </div>
        <p className="text-[0.8rem] text-ink-3">Queda en la auditoría, con tu nombre y el motivo.</p>
        {error !== null && <Notice tone="danger">{error.message}</Notice>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => setMode('buttons')} className={tertiaryButtonClass}>
            Volver
          </button>
          <button type="button" disabled={undo.isPending} onClick={() => undo.mutate()} className={`${primaryButtonClass} px-4`}>
            {undo.isPending ? 'Deshaciendo…' : undoText}
          </button>
        </div>
      </div>
    )
  }

  if (a.status !== 'scheduled' && !canNoShow && !canUndo) return null
  return (
    <div className="flex flex-col gap-2 border-t border-line pt-4">
      {error !== null && <Notice tone="danger">{error.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        {a.status === 'scheduled' && (
          <button type="button" onClick={() => setMode('confirm')} className={secondaryButtonClass}>
            Confirmar
          </button>
        )}
        {canNoShow && (
          <button type="button" disabled={advance.isPending} onClick={() => advance.mutate({ step: 'no_show' })} className={secondaryButtonClass}>
            Marcar ausente
          </button>
        )}
        {canUndo && (
          <button type="button" onClick={() => setMode('undo')} className={secondaryButtonClass}>
            {undoText}
          </button>
        )}
      </div>
    </div>
  )
}

/** Elegir profesional (o el propio, si es Profesional). */
function useProfessionalChoice(ownId: string | null, ownName: string) {
  const { current } = useInstitution()
  const professionals = useQuery({ queryKey: ['professionals', current.id], enabled: ownId === null, queryFn: () => listProfessionals(current.id) })
  const [chosen, setChosen] = useState('')
  const professionalId = ownId ?? chosen
  const selected = professionals.data?.find((p) => p.id === professionalId)
  const picker =
    ownId === null ? (
      <div className="flex flex-col gap-1.5">
        <label htmlFor="quickProfessional" className="text-[0.84rem] font-semibold">
          Profesional
        </label>
        <select id="quickProfessional" value={chosen} onChange={(e) => setChosen(e.target.value)} className={selectClass}>
          <option value="">{professionals.isPending ? 'Cargando…' : 'Elegí uno'}</option>
          {professionals.data?.map((p) => (
            <option key={p.id} value={p.id}>
              {professionalName(p)} ({p.discipline?.name})
            </option>
          ))}
        </select>
      </div>
    ) : null
  return { professionalId, name: ownId !== null ? ownName : selected !== undefined ? professionalName(selected) : '', picker }
}

/** Nuevo turno sin salir del panel: profesional, día y uno de sus horarios libres (o fuera de horario). */
function QuickBook({ date: initialDate, ownId, ownName, onDone }: { date: string; ownId: string | null; ownName: string; onDone: (result: SeriesResult) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const { professionalId, name, picker } = useProfessionalChoice(ownId, ownName)
  const [date, setDate] = useState(initialDate)
  const [slot, setSlot] = useState<{ date: string; time: string; endTime: string; siteName: string } | 'overbook' | null>(null)
  const [now] = useState(() => Date.now())
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today
  const slots = useQuery({
    queryKey: ['availability-day', current.id, professionalId, date],
    enabled: professionalId !== '' && validDate,
    queryFn: () => getAvailability(current.id, professionalId, date, date),
  })

  if (slot !== null && professionalId !== '') {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setSlot(null)} className={`${tertiaryButtonClass} self-start`}>
          ‹ Elegir otro horario
        </button>
        <NewAppointmentForm professionalId={professionalId} professionalName={name} slot={slot === 'overbook' ? null : slot} onDone={onDone} />
      </div>
    )
  }

  const free = slots.data?.filter((s) => Date.parse(s.starts_at) > now) ?? []
  return (
    <div className="flex flex-col gap-4">
      {picker}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="quickDate" className="text-[0.84rem] font-semibold">
          Día
        </label>
        <input id="quickDate" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-control border border-line bg-surface px-3 text-ink" />
      </div>
      {professionalId !== '' && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[0.84rem] font-semibold">Horarios libres</legend>
          {!validDate ? (
            <p className="text-[0.84rem] text-ink-3">Elegí un día de hoy en adelante.</p>
          ) : slots.isError ? (
            <Notice tone="danger">{slots.error.message}</Notice>
          ) : slots.isPending ? (
            <p role="status" className="text-[0.84rem] text-ink-3">
              Cargando…
            </p>
          ) : free.length === 0 ? (
            <p className="text-[0.84rem] text-ink-2">No tiene horarios libres ese día.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {free.map((s) => (
                <button
                  key={s.starts_at}
                  type="button"
                  onClick={() => setSlot({ date: s.slot_date, time: s.start_time, endTime: s.end_time, siteName: s.site_name })}
                  className="rounded-control border border-line bg-surface px-3 py-1.5 text-[0.88rem] font-semibold tabular-nums hover:border-primary hover:bg-primary-soft"
                >
                  {shortTime(s.start_time)} <span className="font-normal text-ink-3">· {s.site_name}</span>
                </button>
              ))}
            </div>
          )}
        </fieldset>
      )}
      {professionalId !== '' && (
        <button type="button" onClick={() => setSlot('overbook')} className={`${tertiaryButtonClass} self-start`}>
          Agendar fuera de horario
        </button>
      )}
    </div>
  )
}

/** Bloquear la agenda de un profesional desde el panel. Los cierres de sede van en Configuración. */
function QuickBlock({ ownId, ownName, onDone }: { ownId: string | null; ownName: string; onDone: (affected: AffectedAppointment[]) => void }) {
  const { professionalId, name, picker } = useProfessionalChoice(ownId, ownName)
  return (
    <div className="flex flex-col gap-4">
      {picker}
      {professionalId !== '' ? <BlockForm key={professionalId} professionalId={professionalId} who={name} onDone={onDone} /> : <p className="text-[0.84rem] text-ink-3">Elegí el profesional.</p>}
    </div>
  )
}

const roomSegments: { filter: Filter; label: string }[] = [
  { filter: 'waiting', label: 'Esperando' },
  { filter: 'upcoming', label: 'Por llegar' },
  { filter: 'in_progress', label: 'En consulta' },
]

/**
 * Sala de espera (docs/pantallas/panel-del-dia.md, sección 3): el mismo panel en el celular, en tarjetas.
 * Un botón grande por tarjeta según el estado; el resto de las acciones, en "Más acciones".
 */
function WaitingRoom(props: {
  list: PanelAppointment[]
  loading: boolean
  error: string | null
  now: number
  title: string
  isToday: boolean
  onToday: () => void
  canArrive: boolean
  canActOn: (a: PanelAppointment) => boolean
  busyId: string | null
  onStep: (id: string, step: Step) => void
  onOpen: (a: PanelAppointment) => void
  onBook: () => void
  notices: ReactNode
}) {
  const [segment, setSegment] = useState<Filter>('waiting')
  const [search, setSearch] = useState('')
  const found = props.list.filter((a) => matchesSearch(a.patient, search))
  // Con algo escrito en el buscador se busca en todo el día, sin importar la pestaña.
  const cards = (search.trim() === '' ? found.filter((a) => matchesFilter(a, segment, props.now)) : found).sort((x, y) => x.starts_at.localeCompare(y.starts_at))

  return (
    <div className="pb-16 desk:hidden">
      <h1 className="text-[1.5rem] font-semibold">Sala de espera</h1>
      <p className="text-ink-2">{props.title}</p>
      {!props.isToday && (
        <button type="button" onClick={props.onToday} className={`${tertiaryButtonClass} mt-1 px-0`}>
          Volver a hoy
        </button>
      )}

      <input
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Buscar paciente o DNI"
        aria-label="Buscar paciente o DNI"
        className="mt-4 h-12 w-full rounded-card border border-line bg-surface px-4 text-ink"
      />

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-card bg-sunk p-1" role="group" aria-label="Ver">
        {roomSegments.map((s) => {
          const active = segment === s.filter && search.trim() === ''
          return (
            <button
              key={s.filter}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setSegment(s.filter)
                setSearch('')
              }}
              className={`min-h-11 rounded-control px-1 text-[0.88rem] ${active ? 'bg-surface font-semibold text-primary shadow-card' : 'text-ink-2'}`}
            >
              {s.label} · {countBy(props.list, s.filter, props.now)}
            </button>
          )
        })}
      </div>

      {props.notices}

      {props.error !== null ? (
        <div className="mt-4">
          <Notice tone="danger">{props.error}</Notice>
        </div>
      ) : props.loading ? (
        <p role="status" className="mt-4 text-ink-3">
          Cargando…
        </p>
      ) : cards.length === 0 ? (
        <p className="mt-4 text-ink-2">{search.trim() !== '' ? `No encontramos a nadie con "${search.trim()}" hoy.` : 'No hay nadie en este grupo.'}</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-3">
          {cards.map((a) => {
            const tag = statusTag(a, props.now)
            const payer = currentPayer(a)
            const action = props.isToday && props.canActOn(a) ? rowAction(a.status) : null
            const shown = action === 'arrive' && !props.canArrive ? null : action
            return (
              <li key={a.id} className="rounded-card border border-line bg-surface p-4 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[1.1rem] font-semibold">{a.patient !== null ? displayName(a.patient) : 'Paciente'}</p>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.8rem] font-semibold whitespace-nowrap tabular-nums ${toneClasses[tag.tone]}`}>{tag.text}</span>
                </div>
                <p className="flex items-center gap-2 text-[0.9rem] text-ink-2">
                  <span className="font-semibold text-ink tabular-nums">{mendozaDateTime(a.starts_at).time}</span>
                  <span aria-hidden="true" className={`size-2 rounded-full ${disciplineColorClass(a.professional?.discipline?.code)}`} />
                  {a.professional !== null ? professionalName(a.professional) : ''}
                </p>
                <p className="mt-1 text-[0.9rem] text-ink-2">{payer ?? 'Sin cobertura cargada'}</p>
                <div className="mt-3 flex gap-2">
                  {shown !== null && (
                    <button
                      type="button"
                      disabled={props.busyId === a.id}
                      onClick={() => props.onStep(a.id, shown)}
                      className={`h-12 flex-1 rounded-control font-semibold disabled:opacity-70 ${shown === 'start' ? 'bg-primary-soft text-primary' : 'border border-line bg-surface text-ink'}`}
                    >
                      {props.busyId === a.id ? 'Guardando…' : actionLabels[shown]}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => props.onOpen(a)}
                    aria-label={`Más acciones con el turno de ${a.patient !== null ? displayName(a.patient) : 'este paciente'}`}
                    className={`h-12 rounded-control border border-line bg-surface px-4 font-semibold text-ink ${shown === null ? 'flex-1' : ''}`}
                  >
                    {shown === null ? 'Ver turno' : '•••'}
                  </button>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <button type="button" onClick={props.onBook} className={`${primaryButtonClass} fixed inset-x-4 bottom-[80px] z-20 h-12 shadow-card`}>
        Nuevo turno
      </button>
    </div>
  )
}

/** Cuarto contador (docs/pantallas/panel-del-dia.md): autorizaciones por vencer. Lleva al tablero. */
function AuthorizationCounter() {
  const { current } = useInstitution()
  const enabled = current.modules.includes('coverage') && current.roles.some((r) => authorizationManagerRoles.includes(r.code))
  const alerts = useQuery({ queryKey: ['authorization-alerts', current.id], enabled, queryFn: () => authorizationAlerts(current.id) })
  if (!enabled || alerts.data == null) return null
  const count = alerts.data.expiringSoon
  return (
    <Link to="/autorizaciones" className="rounded-card border-2 border-transparent bg-surface px-4 py-3 text-left shadow-card hover:border-line">
      <span className={`block text-[1.8rem] leading-tight font-semibold tabular-nums ${count > 0 ? 'text-warn' : ''}`}>{count}</span>
      <span className="text-[0.9rem] text-ink-2">autorizaciones por vencer</span>
    </Link>
  )
}
