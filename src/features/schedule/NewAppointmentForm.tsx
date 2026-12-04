import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { selectClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { searchPatients } from '../patients/patientsApi'
import { documentTypeLabel, listName, todayInMendoza } from '../patients/patientRules'
import { listSites } from '../professionals/professionalsApi'
import { formatLongDay, repeatOptions } from './agendaRules'
import { defaultSeriesEnd, newAppointmentSchema, type NewAppointmentValues } from './appointmentForms'
import { createAppointment, listSessionTypes, type SeriesResult } from './appointmentsApi'

export interface FixedSlot {
  date: string
  time: string
  endTime: string
  siteName: string
}

/**
 * Nuevo turno (flujo 04). Con `slot`, el día, la hora y la sede vienen del horario libre que se tocó.
 * Sin `slot` es un sobreturno: se eligen a mano y queda marcado.
 */
export function NewAppointmentForm(props: {
  professionalId: string
  professionalName: string
  slot: FixedSlot | null
  onDone: (result: SeriesResult) => void
}) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const overbook = props.slot === null
  const sessionTypes = useQuery({ queryKey: ['session-types', current.id], queryFn: () => listSessionTypes(current.id) })
  const sites = useQuery({ queryKey: ['sites', current.id], enabled: overbook, queryFn: () => listSites(current.id) })
  const firstDate = props.slot?.date ?? today

  const { register, handleSubmit, control, setValue, formState } = useForm<NewAppointmentValues>({
    resolver: schemaResolver(newAppointmentSchema(today, overbook)),
    defaultValues: {
      patientId: '',
      sessionTypeId: '',
      date: firstDate,
      time: props.slot?.time.slice(0, 5) ?? '',
      siteId: '',
      overbookReason: '',
      repeat: '0',
      until: defaultSeriesEnd(firstDate),
    },
  })
  const repeat = useWatch({ control, name: 'repeat' })
  const patientId = useWatch({ control, name: 'patientId' })
  const mutation = useMutation({
    mutationFn: (v: NewAppointmentValues) =>
      createAppointment(current.id, {
        patientId: v.patientId,
        professionalId: props.professionalId,
        sessionTypeId: v.sessionTypeId,
        date: v.date,
        time: v.time,
        siteId: overbook ? v.siteId : null,
        overbookReason: overbook ? v.overbookReason : '',
        frequencyWeeks: Number(v.repeat),
        until: v.until,
      }),
    onSuccess: props.onDone,
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      {props.slot !== null ? (
        <p className="text-ink-2">
          <strong className="font-semibold text-ink">{formatLongDay(props.slot.date)}</strong>, de {props.slot.time.slice(0, 5)} a{' '}
          {props.slot.endTime.slice(0, 5)}, con {props.professionalName} en {props.slot.siteName}.
        </p>
      ) : (
        <Notice tone="warn">
          Sobreturno con {props.professionalName}: queda marcado como fuera de horario. Si cae dentro de sus horarios, se da como un turno común.
        </Notice>
      )}

      <PatientPicker selectedId={patientId} onSelect={(id) => setValue('patientId', id, { shouldValidate: formState.isSubmitted })} error={errors.patientId?.message} />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="sessionTypeId" className="text-[0.84rem] font-semibold">
          Tipo de sesión
        </label>
        <select id="sessionTypeId" {...register('sessionTypeId')} aria-invalid={errors.sessionTypeId !== undefined} className={selectClass}>
          <option value="">{sessionTypes.isPending ? 'Cargando…' : 'Elegí uno'}</option>
          {sessionTypes.data?.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        {errors.sessionTypeId && <p className="text-[0.84rem] text-danger">{errors.sessionTypeId.message}</p>}
      </div>

      {overbook && (
        <>
          <div className="grid grid-cols-2 gap-4">
            <FormField id="date" label="Día" error={errors.date?.message} inputProps={{ type: 'date', min: today, ...register('date') }} />
            <FormField id="time" label="Hora" error={errors.time?.message} inputProps={{ type: 'time', step: 300, ...register('time') }} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="siteId" className="text-[0.84rem] font-semibold">
              Sede
            </label>
            <select id="siteId" {...register('siteId')} aria-invalid={errors.siteId !== undefined} className={selectClass}>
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
            <label htmlFor="overbookReason" className="text-[0.84rem] font-semibold">
              Motivo del sobreturno (opcional)
            </label>
            <textarea id="overbookReason" rows={2} {...register('overbookReason')} className="rounded-control border border-line bg-surface px-3 py-2 text-ink" />
          </div>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="repeat" className="text-[0.84rem] font-semibold">
            Repetir
          </label>
          <select id="repeat" {...register('repeat')} className={selectClass}>
            {repeatOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        {repeat !== '0' && <FormField id="until" label="Hasta el" error={errors.until?.message} inputProps={{ type: 'date', ...register('until') }} />}
      </div>
      {repeat !== '0' && (
        <p className="text-[0.8rem] text-ink-3">Si algún día ya está ocupado, se dan los demás y te avisamos cuáles faltaron.</p>
      )}

      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Agendando…' : repeat === '0' ? 'Agendar turno' : 'Agendar turnos'}
      </button>
    </form>
  )
}

/** Buscador de pacientes: apellido, nombre o documento. La base solo devuelve los que la persona puede ver. */
function PatientPicker({ selectedId, onSelect, error }: { selectedId: string; onSelect: (id: string) => void; error: string | undefined }) {
  const { current } = useInstitution()
  const [text, setText] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), 300)
    return () => clearTimeout(timer)
  }, [text])
  const results = useQuery({
    queryKey: ['patients', current.id, query],
    enabled: query.length >= 2,
    placeholderData: keepPreviousData,
    queryFn: () => searchPatients(current.id, query),
  })
  const [chosen, setChosen] = useState<string | null>(null)

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="text-[0.84rem] font-semibold">Paciente</legend>
      {selectedId !== '' && chosen !== null ? (
        <div className="flex items-center justify-between gap-3 rounded-control border border-primary bg-primary-soft px-3 py-2">
          <span className="font-semibold">{chosen}</span>
          <button
            type="button"
            onClick={() => {
              onSelect('')
              setChosen(null)
            }}
            className="text-[0.84rem] font-semibold text-primary"
          >
            Cambiar
          </button>
        </div>
      ) : (
        <>
          <input
            type="search"
            aria-label="Buscar paciente"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Apellido, nombre o documento"
            autoComplete="off"
            aria-invalid={error !== undefined}
            className={`h-11 rounded-control border bg-surface px-3 text-ink ${error ? 'border-danger' : 'border-line'}`}
          />
          {query.length >= 2 && (
            <ul className="max-h-52 overflow-y-auto rounded-control border border-line">
              {results.isError ? (
                <li className="px-3 py-2 text-[0.84rem] text-danger">{results.error.message}</li>
              ) : results.data?.length === 0 ? (
                <li className="px-3 py-2 text-[0.84rem] text-ink-2">No encontramos a nadie con "{query}".</li>
              ) : (
                results.data?.map((p) => (
                  <li key={p.id} className="border-b border-line last:border-b-0">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(p.id)
                        setChosen(listName(p))
                      }}
                      className="flex w-full flex-wrap justify-between gap-x-3 px-3 py-2 text-left hover:bg-sunk"
                    >
                      <span className="font-semibold">{listName(p)}</span>
                      <span className="text-[0.84rem] text-ink-2 tabular-nums">
                        {documentTypeLabel(p.document_type)} {p.document_number} · {p.status_name}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          )}
        </>
      )}
      {error && <p className="text-[0.84rem] text-danger">{error}</p>}
    </fieldset>
  )
}
