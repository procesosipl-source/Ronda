import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Item, secondaryButtonClass, selectClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { todayInMendoza } from '../patients/patientRules'
import { shortTime } from '../professionals/professionalRules'
import { listSites } from '../professionals/professionalsApi'
import { getAvailability } from './agendaApi'
import { appointmentStatusLabels, canChange, formatLongDay, mendozaDateTime } from './agendaRules'
import { correctNoShow, getAttendanceSettings } from '../attendance/attendanceApi'
import { canCorrectNoShow } from '../attendance/attendanceRules'
import {
  blockSchema,
  cancelSchema,
  correctNoShowSchema,
  rescheduleSchema,
  type BlockValues,
  type CancelValues,
  type CorrectNoShowValues,
  type RescheduleValues,
} from './appointmentForms'
import { cancelAppointment, rescheduleAppointment } from './appointmentsApi'
import { createBlock, type AffectedAppointment } from './blocksApi'

const textareaClass = 'rounded-control border border-line bg-surface px-3 py-2 text-ink'

/** Lo que hace falta para mostrar un turno y operar sobre él, venga de la agenda o de la ficha del paciente. */
export interface AppointmentSummary {
  id: string
  professionalId: string
  startsAt: string
  endsAt: string
  status: string
  isOverbook: boolean
  patientId: string | null
  patientName: string
  professionalName: string
  sessionTypeName: string
  siteName: string
  /** Si cae en un feriado o en un horario bloqueado, el motivo. */
  conflict?: string | undefined
  /** Ausentes (ADR 0013): si lo marcó el sistema y, si se corrigió, cuándo y por qué. */
  noShowBySystem?: boolean | undefined
  noShowCorrectedAt?: string | null | undefined
  noShowCorrectionReason?: string | null | undefined
}

function statusText(a: AppointmentSummary): string {
  if (a.status === 'no_show' && a.noShowBySystem === true) return 'Ausente · marcado por el sistema'
  if (a.status === 'attended' && a.noShowCorrectedAt != null) return 'Atendido · corregido'
  return appointmentStatusLabels[a.status] ?? a.status
}

/**
 * Detalle del turno, con Cancelar y Reprogramar (flujo 06). Va dentro de un Modal.
 * `canAct`: la persona puede operar esta agenda. La base lo vuelve a controlar.
 */
export function AppointmentDetail({
  appointment: a,
  canAct,
  onDone,
  extraActions,
}: {
  appointment: AppointmentSummary
  canAct: boolean
  onDone: (message: string) => void
  /** Acciones del día del turno (Panel de turnos): se muestran mientras no se esté cancelando ni reprogramando. */
  extraActions?: ReactNode
}) {
  const { current } = useInstitution()
  const [mode, setMode] = useState<'view' | 'cancel' | 'reschedule' | 'correct'>('view')
  const local = mendozaDateTime(a.startsAt)
  const end = mendozaDateTime(a.endsAt)
  const [now] = useState(() => Date.now())
  const past = Date.parse(a.startsAt) < now
  const settings = useQuery({
    queryKey: ['attendance-settings', current.id],
    enabled: a.status === 'no_show' && canAct,
    queryFn: () => getAttendanceSettings(current.id),
  })
  const correctable =
    canAct && settings.data !== undefined && canCorrectNoShow(a.status, local.date, todayInMendoza(), settings.data.correctionDays)

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-2">
        <Item label="Paciente">
          {a.patientId !== null ? (
            <Link to={`/pacientes/${a.patientId}`} className="font-semibold text-primary hover:underline">
              {a.patientName}
            </Link>
          ) : (
            a.patientName
          )}
        </Item>
        <Item label="Profesional">{a.professionalName}</Item>
        <Item label="Día y hora">
          {formatLongDay(local.date)}, de {local.time} a {end.time}
        </Item>
        <Item label="Sede">{a.siteName}</Item>
        <Item label="Tipo de sesión">{a.sessionTypeName}</Item>
        <Item label="Estado">
          {statusText(a)}
          {a.isOverbook && ' · sobreturno'}
        </Item>
      </dl>
      {a.conflict !== undefined && <Notice tone="warn">{a.conflict} Cancelalo o reprogramalo.</Notice>}
      {a.noShowCorrectedAt != null && (
        <p className="rounded-control bg-sunk px-3 py-2 text-[0.84rem] text-ink-2">
          Estaba como ausente y se corrigió el {formatLongDay(mendozaDateTime(a.noShowCorrectedAt).date).toLowerCase()}: {a.noShowCorrectionReason}
        </p>
      )}

      {mode === 'cancel' && <CancelForm appointment={a} onBack={() => setMode('view')} onDone={() => onDone('Listo, cancelamos el turno.')} />}
      {mode === 'reschedule' && <RescheduleForm appointment={a} onBack={() => setMode('view')} onDone={() => onDone('Listo, reprogramamos el turno.')} />}
      {mode === 'correct' && <CorrectNoShowForm appointment={a} onBack={() => setMode('view')} onDone={() => onDone('Listo, el turno quedó como Atendido.')} />}

      {mode === 'view' && extraActions}

      {mode === 'view' && correctable && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <p className="mr-auto text-[0.8rem] text-ink-3">¿Vino y no se marcó? Se puede corregir hasta {settings.data?.correctionDays} días después del turno.</p>
          <button type="button" onClick={() => setMode('correct')} className={secondaryButtonClass}>
            Corregir: sí vino
          </button>
        </div>
      )}

      {mode === 'view' && canAct && canChange(a.status) && !past && (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => setMode('cancel')} className={secondaryButtonClass}>
            Cancelar turno
          </button>
          <button type="button" onClick={() => setMode('reschedule')} className={secondaryButtonClass}>
            Reprogramar
          </button>
        </div>
      )}
    </div>
  )
}

function CancelForm({ appointment, onBack, onDone }: { appointment: AppointmentSummary; onBack: () => void; onDone: () => void }) {
  const { current } = useInstitution()
  const { register, handleSubmit, formState } = useForm<CancelValues>({
    resolver: schemaResolver(cancelSchema),
    defaultValues: { reason: '', by: 'patient' },
  })
  const mutation = useMutation({
    mutationFn: (v: CancelValues) => cancelAppointment(current.id, appointment.id, v.reason, v.by === 'institution'),
    onSuccess: onDone,
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4 border-t border-line pt-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      <fieldset className="flex flex-col gap-1.5">
        <legend className="text-[0.84rem] font-semibold">¿Quién cancela?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" value="patient" {...register('by')} /> El paciente
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" value="institution" {...register('by')} /> La institución
        </label>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="cancelReason" className="text-[0.84rem] font-semibold">
          Motivo
        </label>
        <textarea id="cancelReason" rows={2} {...register('reason')} aria-invalid={errors.reason !== undefined} className={textareaClass} />
        {errors.reason && <p className="text-[0.84rem] text-danger">{errors.reason.message}</p>}
      </div>
      <p className="text-[0.8rem] text-ink-3">El horario queda libre. El turno no se borra: queda como Cancelado, con el motivo.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onBack} className={tertiaryButtonClass}>
          Volver
        </button>
        <button type="submit" disabled={mutation.isPending} className={`${primaryButtonClass} px-4`}>
          {mutation.isPending ? 'Cancelando…' : 'Cancelar turno'}
        </button>
      </div>
    </form>
  )
}

/** "Corregir: sí vino" (ADR 0013). El ausente pasa a Atendido; queda quién, cuándo y por qué. */
function CorrectNoShowForm({ appointment, onBack, onDone }: { appointment: AppointmentSummary; onBack: () => void; onDone: () => void }) {
  const { current } = useInstitution()
  const { register, handleSubmit, formState } = useForm<CorrectNoShowValues>({
    resolver: schemaResolver(correctNoShowSchema),
    defaultValues: { reason: '' },
  })
  const mutation = useMutation({
    mutationFn: (v: CorrectNoShowValues) => correctNoShow(current.id, appointment.id, v.reason),
    onSuccess: onDone,
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4 border-t border-line pt-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="correctReason" className="text-[0.84rem] font-semibold">
          ¿Qué pasó?
        </label>
        <textarea
          id="correctReason"
          rows={2}
          {...register('reason')}
          aria-invalid={errors.reason !== undefined}
          placeholder="Ej.: vino y no se marcó la llegada"
          className={textareaClass}
        />
        {errors.reason && <p className="text-[0.84rem] text-danger">{errors.reason.message}</p>}
      </div>
      <p className="text-[0.8rem] text-ink-3">El turno pasa a Atendido y cuenta como asistencia. Queda registrado que estaba ausente, quién lo corrigió y por qué.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onBack} className={tertiaryButtonClass}>
          Volver
        </button>
        <button type="submit" disabled={mutation.isPending} className={`${primaryButtonClass} px-4`}>
          {mutation.isPending ? 'Corrigiendo…' : 'Sí vino'}
        </button>
      </div>
    </form>
  )
}

/** Reprogramar: se elige otro día y uno de sus horarios libres, o una hora fuera de horario. */
function RescheduleForm({ appointment, onBack, onDone }: { appointment: AppointmentSummary; onBack: () => void; onDone: () => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const original = mendozaDateTime(appointment.startsAt).date
  const [now] = useState(() => Date.now())
  const { register, handleSubmit, control, setValue, formState } = useForm<RescheduleValues>({
    resolver: schemaResolver(rescheduleSchema(today)),
    defaultValues: { date: original >= today ? original : today, time: '', manual: false, siteId: '', overbookReason: '' },
  })
  const date = useWatch({ control, name: 'date' })
  const time = useWatch({ control, name: 'time' })
  const manual = useWatch({ control, name: 'manual' })
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= today
  const slots = useQuery({
    queryKey: ['availability-day', current.id, appointment.professionalId, date],
    enabled: validDate && !manual,
    queryFn: () => getAvailability(current.id, appointment.professionalId, date, date),
  })
  const sites = useQuery({ queryKey: ['sites', current.id], enabled: manual, queryFn: () => listSites(current.id) })
  const mutation = useMutation({
    mutationFn: (v: RescheduleValues) =>
      rescheduleAppointment(current.id, appointment.id, {
        date: v.date,
        time: v.time,
        siteId: v.manual ? v.siteId : null,
        overbookReason: v.manual ? v.overbookReason : '',
      }),
    onSuccess: onDone,
  })
  const { errors } = formState
  const futureSlots = slots.data?.filter((s) => Date.parse(s.starts_at) > now) ?? []

  return (
    <form className="flex flex-col gap-4 border-t border-line pt-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      <FormField
        id="rescheduleDate"
        label="Nuevo día"
        error={errors.date?.message}
        inputProps={{ type: 'date', min: today, ...register('date', { onChange: () => setValue('time', '') }) }}
      />

      {manual ? (
        <>
          <FormField id="rescheduleTime" label="Hora" error={errors.time?.message} inputProps={{ type: 'time', step: 300, ...register('time') }} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rescheduleSite" className="text-[0.84rem] font-semibold">
              Sede
            </label>
            <select id="rescheduleSite" {...register('siteId')} aria-invalid={errors.siteId !== undefined} className={selectClass}>
              <option value="">{sites.isPending ? 'Cargando…' : 'Elegí una'}</option>
              {sites.data?.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            {errors.siteId && <p className="text-[0.84rem] text-danger">{errors.siteId.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="rescheduleReason" className="text-[0.84rem] font-semibold">
              Motivo del sobreturno (opcional)
            </label>
            <textarea id="rescheduleReason" rows={2} {...register('overbookReason')} className={textareaClass} />
          </div>
        </>
      ) : (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="text-[0.84rem] font-semibold">Horarios libres</legend>
          {!validDate ? (
            <p className="text-[0.84rem] text-ink-3">Elegí un día para ver los horarios libres.</p>
          ) : slots.isError ? (
            <Notice tone="danger">{slots.error.message}</Notice>
          ) : slots.isPending ? (
            <p role="status" className="text-[0.84rem] text-ink-3">
              Cargando…
            </p>
          ) : futureSlots.length === 0 ? (
            <p className="text-[0.84rem] text-ink-2">No tiene horarios libres ese día. Probá con otro o agendalo fuera de horario.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {futureSlots.map((s) => {
                const value = shortTime(s.start_time)
                const chosen = time === value
                return (
                  <button
                    key={s.starts_at}
                    type="button"
                    aria-pressed={chosen}
                    onClick={() => setValue('time', value, { shouldValidate: formState.isSubmitted })}
                    className={`rounded-control border px-3 py-1.5 text-[0.88rem] font-semibold tabular-nums ${chosen ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface hover:bg-sunk'}`}
                  >
                    {value} <span className="font-normal text-ink-3">· {s.site_name}</span>
                  </button>
                )
              })}
            </div>
          )}
          {errors.time && <p className="text-[0.84rem] text-danger">{errors.time.message}</p>}
        </fieldset>
      )}

      <button
        type="button"
        onClick={() => {
          setValue('manual', !manual)
          setValue('time', '')
        }}
        className={`${tertiaryButtonClass} self-start`}
      >
        {manual ? 'Elegir entre los horarios libres' : 'Agendar fuera de horario'}
      </button>

      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onBack} className={tertiaryButtonClass}>
          Volver
        </button>
        <button type="submit" disabled={mutation.isPending} className={`${primaryButtonClass} px-4`}>
          {mutation.isPending ? 'Reprogramando…' : 'Reprogramar'}
        </button>
      </div>
    </form>
  )
}

/**
 * Bloquear una agenda: la de un profesional (`professionalId`) o, sin él, una sede entera.
 * Devuelve los turnos que quedan adentro: no se tocan, alguien decide qué hacer con cada uno.
 */
export function BlockForm(props: { professionalId?: string; who: string; onDone: (affected: AffectedAppointment[]) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const forSite = props.professionalId === undefined
  const sites = useQuery({ queryKey: ['sites', current.id], enabled: forSite, queryFn: () => listSites(current.id) })
  const { register, handleSubmit, control, formState } = useForm<BlockValues>({
    resolver: schemaResolver(blockSchema(today, forSite)),
    defaultValues: { siteId: '', allDay: false, fromDate: today, fromTime: '', toDate: today, toTime: '', reason: '' },
  })
  const allDay = useWatch({ control, name: 'allDay' })
  const mutation = useMutation({
    mutationFn: (v: BlockValues) =>
      createBlock(current.id, forSite ? { siteId: v.siteId } : { professionalId: props.professionalId as string }, v, v.reason),
    onSuccess: props.onDone,
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      {forSite ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="blockSite" className="text-[0.84rem] font-semibold">
            Sede
          </label>
          <select id="blockSite" {...register('siteId')} aria-invalid={errors.siteId !== undefined} className={selectClass}>
            <option value="">{sites.isPending ? 'Cargando…' : 'Elegí una'}</option>
            {sites.data?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          {errors.siteId && <p className="text-[0.84rem] text-danger">{errors.siteId.message}</p>}
        </div>
      ) : (
        <p className="text-ink-2">
          Agenda de <strong className="font-semibold text-ink">{props.who}</strong>. En ese rango no se dan turnos.
        </p>
      )}

      <label className="flex items-center gap-2">
        <input type="checkbox" {...register('allDay')} /> Días completos
      </label>
      <div className="grid grid-cols-2 gap-4">
        <FormField id="blockFromDate" label={allDay ? 'Desde el' : 'Día de inicio'} error={errors.fromDate?.message} inputProps={{ type: 'date', min: today, ...register('fromDate') }} />
        {!allDay && <FormField id="blockFromTime" label="Desde las" error={errors.fromTime?.message} inputProps={{ type: 'time', step: 300, ...register('fromTime') }} />}
        <FormField id="blockToDate" label={allDay ? 'Hasta el' : 'Día de fin'} error={errors.toDate?.message} inputProps={{ type: 'date', min: today, ...register('toDate') }} />
        {!allDay && <FormField id="blockToTime" label="Hasta las" error={errors.toTime?.message} inputProps={{ type: 'time', step: 300, ...register('toTime') }} />}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="blockReason" className="text-[0.84rem] font-semibold">
          Motivo
        </label>
        <textarea id="blockReason" rows={2} {...register('reason')} aria-invalid={errors.reason !== undefined} placeholder={forSite ? 'Ej.: corte de luz, mudanza' : 'Ej.: reunión de equipo, licencia'} className={textareaClass} />
        {errors.reason && <p className="text-[0.84rem] text-danger">{errors.reason.message}</p>}
      </div>
      <p className="text-[0.8rem] text-ink-3">Si ya hay turnos en ese rango, no se cancelan solos: te mostramos cuáles son para que decidas qué hacer con cada uno.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Bloqueando…' : forSite ? 'Cerrar la sede' : 'Bloquear'}
      </button>
    </form>
  )
}

/** Turnos que quedaron adentro de un bloqueo o de un feriado nuevo. */
export function AffectedList({ affected, where }: { affected: AffectedAppointment[]; where: string }) {
  if (affected.length === 0) return <Notice tone="ok">Listo. No había turnos dados en ese rango.</Notice>
  return (
    <div className="rounded-control bg-warn-soft px-3 py-2.5 text-[0.84rem] text-warn" role="status">
      <p className="font-semibold">
        {affected.length === 1 ? 'Queda un turno dado' : `Quedan ${affected.length} turnos dados`} {where}. Cancelalos o reprogramalos desde la agenda:
      </p>
      <ul className="mt-1 list-disc pl-5">
        {affected.map((a) => {
          const local = mendozaDateTime(a.starts_at)
          return (
            <li key={a.appointment_id}>
              {formatLongDay(local.date)} a las {local.time}: {a.patient}, con {a.professional}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
