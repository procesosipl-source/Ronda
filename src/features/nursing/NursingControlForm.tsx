import { useMutation } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { useInstitution } from '../institutions/institutionContext'
import { mendozaDateTime } from '../schedule/agendaRules'
import { resolveTime } from '../medication/roundRules'
import { recordNursingControl } from './nursingApi'
import { isError, outOfRangeLabel, parseBloodPressure, parseVital, type VitalSign } from './nursingRules'

/** Cargar y firmar un control de enfermería (flujo 16). Firmado, no se modifica: se corrige por adenda. */
export function NursingControlForm({ patientId, patientName, onDone }: { patientId: string; patientName: string; onDone: (message: string, outOfRange: VitalSign[]) => void }) {
  const { current } = useInstitution()
  const [now, setNow] = useState(() => new Date())
  const [bp, setBp] = useState('')
  const [temp, setTemp] = useState('')
  const [hr, setHr] = useState('')
  const [spo2, setSpo2] = useState('')
  const [note, setNote] = useState('')
  const [time, setTime] = useState(() => mendozaDateTime(new Date().toISOString()).time)

  const pressure = parseBloodPressure(bp)
  const temperature = parseVital(temp, 30, 45, false)
  const heartRate = parseVital(hr, 20, 250)
  const saturation = parseVital(spo2, 50, 100)
  const takenAt = resolveTime(time, now.toISOString())
  const timeError = takenAt === null ? 'Elegí la hora.' : new Date(takenAt).getTime() > now.getTime() + 60_000 ? 'La hora no puede ser futura.' : undefined
  const empty = pressure === null && temperature === null && heartRate === null && saturation === null && note.trim() === ''
  const invalid = empty || [pressure, temperature, heartRate, saturation].some(isError) || timeError !== undefined

  const mutation = useMutation({
    mutationFn: () =>
      recordNursingControl(current.id, patientId, {
        systolic: pressure !== null && !isError(pressure) ? pressure.systolic : null,
        diastolic: pressure !== null && !isError(pressure) ? pressure.diastolic : null,
        temperature: typeof temperature === 'number' ? temperature : null,
        heartRate: typeof heartRate === 'number' ? heartRate : null,
        spo2: typeof saturation === 'number' ? saturation : null,
        note,
        takenAt,
      }),
    onSuccess: (r) =>
      onDone(
        r.outOfRange.length > 0 ? `Firmaste el control de ${patientName}. Fuera de rango: ${outOfRangeLabel(r.outOfRange)}. Avisá a la guardia.` : `Firmaste el control de ${patientName}.`,
        r.outOfRange,
      ),
  })
  const err = (v: unknown) => (isError(v) ? v.error : undefined)
  const touch = () => setNow(new Date())

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!invalid) mutation.mutate()
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <FormField id="ctlBp" label="Tensión arterial" error={err(pressure)} inputProps={{ value: bp, placeholder: '120/80', inputMode: 'numeric', onChange: (e) => setBp(e.target.value) }} />
        <FormField id="ctlTemp" label="Temperatura (°C)" error={err(temperature)} inputProps={{ value: temp, placeholder: '36,5', inputMode: 'decimal', onChange: (e) => setTemp(e.target.value) }} />
        <FormField id="ctlHr" label="Frec. cardíaca" error={err(heartRate)} inputProps={{ value: hr, placeholder: '80', inputMode: 'numeric', onChange: (e) => setHr(e.target.value) }} />
        <FormField id="ctlSpo2" label="Saturación (%)" error={err(saturation)} inputProps={{ value: spo2, placeholder: '97', inputMode: 'numeric', onChange: (e) => setSpo2(e.target.value) }} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ctlNote" className="text-[0.84rem] font-semibold">
          Nota de enfermería
        </label>
        <textarea
          id="ctlNote"
          rows={4}
          value={note}
          placeholder="Cómo pasó el turno, sueño, alimentación, conducta"
          onChange={(e) => setNote(e.target.value)}
          className="rounded-control border border-line bg-surface px-3 py-2 text-ink"
        />
      </div>
      <FormField
        id="ctlTime"
        label="Hora del control"
        error={timeError}
        inputProps={{
          type: 'time',
          value: time,
          onChange: (e) => {
            touch()
            setTime(e.target.value)
          },
        }}
      />
      <p className="text-[0.84rem] text-ink-3">Al firmar, el control entra en la historia clínica y no se modifica: se corrige con una adenda.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={invalid || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Firmando…' : 'Firmar el control'}
      </button>
    </form>
  )
}
