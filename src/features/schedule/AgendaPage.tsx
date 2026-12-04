import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { selectClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { todayInMendoza } from '../patients/patientRules'
import { disciplineColorClass, professionalListName, professionalName, shortTime } from '../professionals/professionalRules'
import { listProfessionals } from '../professionals/professionalsApi'
import { agendaViewerRoles, getAvailability, getDefaultAppointmentMinutes, getMyProfessional, type Slot } from './agendaApi'
import { addDays, formatLongDay, formatMinutes, formatShortDay, formatWeekRange, groupByDay, weekDays, weekStart } from './agendaRules'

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
          <Week institutionId={current.id} professionalId={professionalId} monday={monday} today={today} disciplineCode={selected?.discipline?.code} ownMinutes={selected?.appointment_minutes} seesAll={seesAll} />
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

function Week(props: {
  institutionId: string
  professionalId: string
  monday: string
  today: string
  disciplineCode: string | null | undefined
  ownMinutes: number | null | undefined
  seesAll: boolean
}) {
  const days = weekDays(props.monday)
  const slots = useQuery({
    queryKey: ['availability', props.institutionId, props.professionalId, props.monday],
    placeholderData: keepPreviousData,
    queryFn: () => getAvailability(props.institutionId, props.professionalId, days[0] as string, days[6] as string),
  })
  const defaultMinutes = useQuery({
    queryKey: ['default-appointment-minutes', props.institutionId],
    queryFn: () => getDefaultAppointmentMinutes(props.institutionId),
  })

  if (slots.isError) return <Notice tone="danger">{slots.error.message}</Notice>
  if (slots.isPending) return <p role="status" className="text-ink-3">Cargando…</p>

  const byDay = groupByDay(days, slots.data)
  const ownMinutes = props.ownMinutes ?? null

  return (
    <>
      {defaultMinutes.data !== undefined && (
        <p className="mb-3 text-[0.84rem] text-ink-3">
          Turnos de {formatMinutes(ownMinutes ?? defaultMinutes.data)}
          {ownMinutes === null ? ', la duración de la clínica.' : props.seesAll ? ', la duración propia de este profesional.' : ', tu duración propia.'}
        </p>
      )}
      {slots.data.length === 0 ? (
        <p className="text-ink-2">
          No tiene horarios de atención esta semana.
          {props.seesAll && ' Se cargan en su ficha, en Profesionales.'}
        </p>
      ) : (
        <div className="grid gap-3 desk:grid-cols-7">
          {days.map((day) => {
            const list = byDay.get(day) ?? []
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
                    {list.map((slot) => (
                      <SlotCard key={`${slot.slot_date}-${slot.start_time}`} slot={slot} disciplineCode={props.disciplineCode} past={slot.slot_date < props.today} />
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

function SlotCard({ slot, disciplineCode, past }: { slot: Slot; disciplineCode: string | null | undefined; past: boolean }) {
  return (
    <li className={`flex rounded-control border border-line bg-surface ${past ? 'opacity-65' : ''}`}>
      <span aria-hidden="true" className={`w-[3px] shrink-0 rounded-l-control ${disciplineColorClass(disciplineCode)}`} />
      <span className="px-2.5 py-1.5">
        <span className="block font-semibold tabular-nums">
          {shortTime(slot.start_time)} a {shortTime(slot.end_time)}
        </span>
        <span className="block text-[0.76rem] text-ink-3">{slot.site_name} · libre</span>
      </span>
    </li>
  )
}
