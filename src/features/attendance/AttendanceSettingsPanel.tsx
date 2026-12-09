import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { useInstitution } from '../institutions/institutionContext'
import { getAttendanceSettings, setAttendanceSettings, type AttendanceSettings } from './attendanceApi'

/**
 * Cierre del día y corrección de ausentes (ADR 0013). Solo Dirección; la base lo vuelve a controlar.
 * A la hora de cierre, los turnos que nadie marcó pasan solos a Ausente.
 */
export function AttendanceSettingsPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const settings = useQuery({
    queryKey: ['attendance-settings', current.id],
    queryFn: () => getAttendanceSettings(current.id),
  })

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Cierre del día y ausentes</h2>
      </header>
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        {settings.isError ? (
          <Notice tone="danger">{settings.error.message}</Notice>
        ) : settings.isPending ? (
          <p role="status" className="text-ink-3">
            Cargando…
          </p>
        ) : (
          <>
            <p className="text-ink-2">
              Todos los días a las <strong className="font-semibold text-ink">{settings.data.dayCloseTime}</strong>, los turnos que nadie marcó pasan solos a
              Ausente. Si el paciente sí vino, se corrige desde el turno hasta{' '}
              <strong className="font-semibold text-ink">{settings.data.correctionDays === 1 ? '1 día' : `${settings.data.correctionDays} días`}</strong> después.
            </p>
            <SettingsForm key={`${settings.data.dayCloseTime}-${settings.data.correctionDays}`} initial={settings.data} onDone={onDone} />
          </>
        )}
      </div>
    </section>
  )
}

function SettingsForm({ initial, onDone }: { initial: AttendanceSettings; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [time, setTime] = useState(initial.dayCloseTime)
  const [days, setDays] = useState(String(initial.correctionDays))
  const [errors, setErrors] = useState<{ time?: string; days?: string }>({})
  const mutation = useMutation({
    mutationFn: (v: AttendanceSettings) => setAttendanceSettings(current.id, v),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['attendance-settings', current.id] })
      onDone('Listo, guardamos el cierre del día.')
    },
  })

  const submit = () => {
    const next: typeof errors = {}
    if (!/^\d{2}:\d{2}$/.test(time)) next.time = 'Elegí la hora de cierre.'
    if (!/^\d+$/.test(days.trim()) || Number(days) < 1 || Number(days) > 60) next.days = 'Escribí un plazo entre 1 y 60 días.'
    setErrors(next)
    if (next.time === undefined && next.days === undefined) mutation.mutate({ dayCloseTime: time, correctionDays: Number(days) })
  }
  const unchanged = time === initial.dayCloseTime && days.trim() === String(initial.correctionDays)

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
      noValidate
    >
      <div className="w-[160px]">
        <FormField id="dayCloseTime" label="Hora de cierre" error={errors.time} inputProps={{ type: 'time', step: 900, value: time, onChange: (e) => setTime(e.target.value) }} />
      </div>
      <div className="w-[200px]">
        <FormField
          id="correctionDays"
          label="Días para corregir"
          error={errors.days}
          inputProps={{ type: 'number', inputMode: 'numeric', min: 1, max: 60, value: days, onChange: (e) => setDays(e.target.value) }}
        />
      </div>
      <button type="submit" disabled={mutation.isPending || unchanged} className={`px-4 ${primaryButtonClass}`}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
      {mutation.isError && (
        <div className="w-full">
          <Notice tone="danger">{mutation.error.message}</Notice>
        </div>
      )}
    </form>
  )
}
