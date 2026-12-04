import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Item, Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, formatDate, todayInMendoza } from '../patients/patientRules'
import { formatMinutes } from '../schedule/agendaRules'
import { ProfessionalForm } from './ProfessionalForm'
import { scheduleSchema, type ScheduleValues } from './professionalForms'
import {
  disciplineColorClass,
  formatLicense,
  professionalName,
  shortTime,
  teamRoleLabel,
  teamRoleOrder,
  weekdayNames,
  weekdays,
  weekdayShort,
} from './professionalRules'
import {
  addSchedule,
  deactivateProfessional,
  endSchedule,
  getProfessional,
  linkProfessionalUser,
  listProfessionalPatients,
  listProfessionals,
  listProfessionalUsers,
  listSchedules,
  listSites,
  professionalEditorRoles,
  type Professional,
  type Schedule,
} from './professionalsApi'

type Dialog = { kind: 'edit' } | { kind: 'user' } | { kind: 'addSchedule' } | { kind: 'endSchedule'; schedule: Schedule } | { kind: 'deactivate' } | null

/** Ficha del profesional: datos, usuario con el que entra, horarios y pacientes a cargo. */
export function ProfessionalPage() {
  const { current } = useInstitution()
  const { professionalId = '' } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<string | null>(() => readNotice(location.state))
  const [dialog, setDialog] = useState<Dialog>(null)
  const queryClient = useQueryClient()
  const canEdit = current.roles.some((role) => professionalEditorRoles.includes(role.code))

  const professional = useQuery({
    queryKey: ['professional', current.id, professionalId],
    queryFn: () => getProfessional(current.id, professionalId),
  })

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['professional', current.id, professionalId] })
    void queryClient.invalidateQueries({ queryKey: ['professionals', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['schedules', current.id] })
  }

  if (professional.isError) return <Shell><Notice tone="danger">{professional.error.message}</Notice></Shell>
  if (professional.isPending) return <Shell><p role="status" className="text-ink-3">Cargando…</p></Shell>
  if (professional.data === null) return <Shell><p className="text-ink-2">No encontramos este profesional. Puede que lo hayan dado de baja.</p></Shell>
  const p = professional.data

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.6rem] font-semibold">{professionalName(p)}</h1>
        <span className="flex items-center gap-1.5 rounded-full bg-sunk px-2.5 py-0.5 text-[0.8rem] font-semibold text-ink-2">
          <span aria-hidden="true" className={`size-2 rounded-full ${disciplineColorClass(p.discipline?.code)}`} />
          {p.discipline?.name}
        </span>
      </div>
      <p className="mt-1 text-ink-2 tabular-nums">{formatLicense(p)}</p>

      {notice !== null && (
        <div className="mt-3">
          <Notice tone="ok">{notice}</Notice>
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Datos" onEdit={canEdit ? () => setDialog({ kind: 'edit' }) : undefined}>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
            <Item label="Disciplina">{p.discipline?.name}</Item>
            <Item label="Matrícula">{formatLicense(p)}</Item>
            <Item label="Teléfono">{p.phone ?? 'Sin cargar'}</Item>
            <Item label="Email">{p.email ?? 'Sin cargar'}</Item>
            <Item label="Duración de los turnos">{p.appointment_minutes === null ? 'La de la clínica' : formatMinutes(p.appointment_minutes)}</Item>
          </dl>
        </Panel>

        <Panel
          title="Usuario para entrar a Ronda"
          action={
            canEdit ? (
              <button type="button" onClick={() => setDialog({ kind: 'user' })} className={secondaryButtonClass}>
                {p.user_id === null ? 'Vincular' : 'Cambiar'}
              </button>
            ) : undefined
          }
        >
          {p.user === null ? (
            <p className="text-ink-2">
              No tiene usuario: otra persona carga lo suyo. Si va a usar Ronda, invitalo desde Configuración con el rol Profesional y después vinculalo acá.
            </p>
          ) : (
            <p>
              Entra como <strong className="font-semibold">{p.user.full_name}</strong>. Ve a los pacientes de los equipos tratantes que integra.
            </p>
          )}
        </Panel>

        <SchedulesPanel
          professionalId={p.id}
          canEdit={canEdit}
          onAdd={() => setDialog({ kind: 'addSchedule' })}
          onEnd={(schedule) => setDialog({ kind: 'endSchedule', schedule })}
        />

        <PatientsPanel professionalId={p.id} />
      </div>

      {canEdit && (
        <div className="mt-6">
          <button type="button" onClick={() => setDialog({ kind: 'deactivate' })} className={`-ml-3 ${tertiaryButtonClass}`}>
            Dar de baja a {professionalName(p)}
          </button>
        </div>
      )}

      <Modal title="Datos del profesional" open={dialog?.kind === 'edit'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'edit' && <ProfessionalForm professional={p} onDone={(_id, message) => done(message)} />}
      </Modal>
      <Modal title="Usuario para entrar a Ronda" open={dialog?.kind === 'user'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'user' && <LinkUserForm professional={p} onDone={done} />}
      </Modal>
      <Modal title="Agregar horario" open={dialog?.kind === 'addSchedule'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'addSchedule' && <AddScheduleForm professionalId={p.id} onDone={done} />}
      </Modal>
      <Modal title="Quitar horario" open={dialog?.kind === 'endSchedule'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'endSchedule' && <EndScheduleForm schedule={dialog.schedule} onDone={done} />}
      </Modal>
      <Modal title="Dar de baja" open={dialog?.kind === 'deactivate'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'deactivate' && (
          <DeactivateForm professional={p} onDone={(message) => void navigate('/profesionales', { state: { notice: message } })} />
        )}
      </Modal>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <section className="max-w-[1100px]">
      <Link to="/profesionales" className={`-ml-3 ${tertiaryButtonClass}`}>
        ← Profesionales
      </Link>
      <div className="mt-2">{children}</div>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Horarios
// ---------------------------------------------------------------------------

function schedulePeriod(s: Schedule, today: string): string | null {
  if (s.valid_from > today) return `Empieza el ${formatDate(s.valid_from)}`
  if (s.valid_to !== null) return `Hasta el ${formatDate(s.valid_to)}, sin incluir`
  return null
}

function SchedulesPanel(props: { professionalId: string; canEdit: boolean; onAdd: () => void; onEnd: (s: Schedule) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const schedules = useQuery({
    queryKey: ['schedules', current.id, props.professionalId, today],
    queryFn: () => listSchedules(current.id, props.professionalId, today),
  })

  return (
    <Panel
      title="Horarios de atención"
      action={
        props.canEdit ? (
          <button type="button" onClick={props.onAdd} className={secondaryButtonClass}>
            Agregar
          </button>
        ) : undefined
      }
    >
      {schedules.isError ? (
        <Notice tone="danger">{schedules.error.message}</Notice>
      ) : schedules.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : schedules.data.length === 0 ? (
        <p className="text-ink-2">Sin horarios cargados. Sin horarios no aparece en la agenda.</p>
      ) : (
        <ul className="-my-2">
          {schedules.data.map((s) => {
            const period = schedulePeriod(s, today)
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                <div className="min-w-[180px] flex-1">
                  <p className="tabular-nums">
                    <span className="inline-block w-24 font-semibold">{weekdayNames[s.weekday]}</span>
                    {shortTime(s.start_time)} a {shortTime(s.end_time)}
                  </p>
                  <p className="text-[0.84rem] text-ink-3">
                    {s.site?.name}
                    {period !== null && ` · ${period}`}
                  </p>
                </div>
                {props.canEdit && s.valid_to === null && (
                  <button type="button" onClick={() => props.onEnd(s)} className={tertiaryButtonClass}>
                    Quitar
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}

function AddScheduleForm({ professionalId, onDone }: { professionalId: string; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const sites = useQuery({ queryKey: ['sites', current.id], queryFn: () => listSites(current.id) })
  const { register, handleSubmit, formState, setValue, control } = useForm<ScheduleValues>({
    resolver: schemaResolver(scheduleSchema(today)),
    defaultValues: { siteId: '', weekdays: [], startTime: '09:00', endTime: '13:00', validFrom: today },
  })
  const chosenDays = useWatch({ control, name: 'weekdays' })
  const [saved, setSaved] = useState<number[]>([])
  const mutation = useMutation({
    // Un horario por día. Si uno falla (por ejemplo, se superpone), los anteriores quedan guardados y se avisa.
    mutationFn: async (values: ScheduleValues) => {
      const ok: number[] = []
      for (const weekday of [...values.weekdays].sort()) {
        if (saved.includes(weekday)) continue
        try {
          await addSchedule(current.id, professionalId, { ...values, weekday })
          ok.push(weekday)
        } catch (error) {
          setSaved((prev) => [...prev, ...ok])
          throw new Error(`${weekdayNames[weekday]}: ${(error as Error).message}`)
        }
      }
      return [...saved, ...ok]
    },
    onSuccess: (days) => onDone(days.length === 1 ? 'Agregamos el horario.' : `Agregamos ${days.length} horarios.`),
  })
  const { errors } = formState

  const toggle = (day: number) => {
    const next = chosenDays.includes(day) ? chosenDays.filter((d) => d !== day) : [...chosenDays, day]
    setValue('weekdays', next, { shouldValidate: formState.isSubmitted })
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <fieldset>
        <legend className="text-[0.84rem] font-semibold">Días</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {weekdays.map((day) => {
            const active = chosenDays.includes(day)
            return (
              <button
                key={day}
                type="button"
                aria-pressed={active}
                disabled={saved.includes(day)}
                onClick={() => toggle(day)}
                className={`h-10 min-w-12 rounded-control border px-3 text-[0.9rem] font-semibold disabled:opacity-65 ${
                  active ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface text-ink hover:bg-sunk'
                }`}
              >
                {weekdayShort[day]}
              </button>
            )
          })}
        </div>
        {errors.weekdays && <p className="mt-1.5 text-[0.84rem] text-danger">{errors.weekdays.message}</p>}
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <FormField id="startTime" label="Desde las" error={errors.startTime?.message} inputProps={{ type: 'time', step: 300, ...register('startTime') }} />
        <FormField id="endTime" label="Hasta las" error={errors.endTime?.message} inputProps={{ type: 'time', step: 300, ...register('endTime') }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="siteId" className="text-[0.84rem] font-semibold">
          Sede
        </label>
        <select id="siteId" {...register('siteId')} aria-invalid={errors.siteId !== undefined} className={selectClass}>
          <option value="">{sites.isPending ? 'Cargando…' : 'Elegí una'}</option>
          {sites.data?.map((site) => (
            <option key={site.id} value={site.id}>
              {site.name}
            </option>
          ))}
        </select>
        {errors.siteId && <p className="text-[0.84rem] text-danger">{errors.siteId.message}</p>}
      </div>
      <FormField id="validFrom" label="Rige desde" error={errors.validFrom?.message} inputProps={{ type: 'date', min: today, ...register('validFrom') }} />
      {saved.length > 0 && <Notice tone="ok">Ya guardamos: {saved.map((d) => weekdayNames[d]).join(', ')}.</Notice>}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Agregar horario'}
      </button>
    </form>
  )
}

function EndScheduleForm({ schedule, onDone }: { schedule: Schedule; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const [validTo, setValidTo] = useState(today)
  const mutation = useMutation({
    mutationFn: () => endSchedule(current.id, schedule.id, validTo),
    onSuccess: () => onDone(`Quitamos el horario de los ${weekdayNames[schedule.weekday]?.toLowerCase()}.`),
  })
  const notStarted = schedule.valid_from > today

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">
          {weekdayNames[schedule.weekday]} de {shortTime(schedule.start_time)} a {shortTime(schedule.end_time)}
        </strong>{' '}
        en {schedule.site?.name}.{' '}
        {notStarted ? 'Todavía no empezó: no va a regir nunca.' : 'Desde la fecha que elijas deja de aparecer en la agenda. Hasta ahí queda en el historial.'}
      </p>
      {!notStarted && (
        <FormField id="validTo" label="Deja de atender desde" inputProps={{ type: 'date', min: today, value: validTo, onChange: (e) => setValidTo(e.target.value) }} />
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending || validTo === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Quitando…' : 'Quitar horario'}
      </button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Pacientes del profesional
// ---------------------------------------------------------------------------

function PatientsPanel({ professionalId }: { professionalId: string }) {
  const { current } = useInstitution()
  const patients = useQuery({
    queryKey: ['professional-patients', current.id, professionalId],
    queryFn: () => listProfessionalPatients(current.id, professionalId),
  })
  const rows = (patients.data ?? [])
    .filter((row) => row.patient !== null)
    .sort((a, b) => teamRoleOrder(a.team_role) - teamRoleOrder(b.team_role) || (a.patient?.last_name ?? '').localeCompare(b.patient?.last_name ?? '', 'es'))

  return (
    <Panel title="Pacientes">
      {patients.isError ? (
        <Notice tone="danger">{patients.error.message}</Notice>
      ) : patients.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : rows.length === 0 ? (
        <p className="text-ink-2">No integra ningún equipo tratante. Se lo suma desde la ficha de cada paciente.</p>
      ) : (
        <ul className="-my-2">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 border-b border-line py-2.5 last:border-b-0">
              {row.patient !== null && (
                <Link to={`/pacientes/${row.patient.id}`} className="font-semibold text-primary hover:underline">
                  {displayName(row.patient)}
                </Link>
              )}
              <span className="text-[0.84rem] text-ink-2">
                {teamRoleLabel(row.team_role)} · desde {formatDate(row.valid_from)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------------------
// Usuario vinculado y baja
// ---------------------------------------------------------------------------

function LinkUserForm({ professional, onDone }: { professional: Professional; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const users = useQuery({ queryKey: ['professional-users', current.id], queryFn: () => listProfessionalUsers(current.id) })
  const professionals = useQuery({ queryKey: ['professionals', current.id], queryFn: () => listProfessionals(current.id) })
  const [userId, setUserId] = useState(professional.user_id ?? '')
  // Los usuarios ya vinculados a otro profesional no se ofrecen.
  const taken = new Set((professionals.data ?? []).filter((p) => p.id !== professional.id && p.user_id !== null).map((p) => p.user_id))
  const options = (users.data ?? []).filter((u) => !taken.has(u.userId))
  const mutation = useMutation({
    mutationFn: () => linkProfessionalUser(current.id, professional.id, userId === '' ? null : userId),
    onSuccess: () => onDone(userId === '' ? `${professionalName(professional)} quedó sin usuario.` : `Vinculamos el usuario de ${professionalName(professional)}.`),
  })

  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        Con el usuario vinculado, esta persona ve a los pacientes de los equipos tratantes que integra. Es un cambio de permisos: queda en la auditoría.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="userId" className="text-[0.84rem] font-semibold">
          Usuario
        </label>
        <select id="userId" value={userId} onChange={(e) => setUserId(e.target.value)} className={selectClass}>
          <option value="">Sin usuario</option>
          {options.map((u) => (
            <option key={u.userId} value={u.userId}>
              {u.fullName}
            </option>
          ))}
        </select>
        <p className="text-[0.8rem] text-ink-3">Aparecen las personas con el rol Profesional que todavía no están vinculadas a otra ficha.</p>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button
        type="button"
        onClick={() => mutation.mutate()}
        disabled={mutation.isPending || userId === (professional.user_id ?? '')}
        className={primaryButtonClass}
      >
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </div>
  )
}

function DeactivateForm({ professional, onDone }: { professional: Professional; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const mutation = useMutation({
    mutationFn: () => deactivateProfessional(current.id, professional.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['professionals', current.id] })
      onDone(`Dimos de baja a ${professionalName(professional)}.`)
    },
  })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{professionalName(professional)}</strong> deja de aparecer en la lista y en la agenda, y sus horarios se
        cierran hoy. Lo que registró sigue en el sistema. Si todavía integra equipos tratantes, primero hay que quitarlo de esos equipos.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Dando de baja…' : 'Dar de baja'}
      </button>
    </div>
  )
}

function readNotice(state: unknown): string | null {
  if (typeof state === 'object' && state !== null && 'notice' in state && typeof state.notice === 'string') {
    return state.notice
  }
  return null
}
