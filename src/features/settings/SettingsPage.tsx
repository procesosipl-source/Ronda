import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { supabase } from '../../lib/supabase'
import { useInstitution } from '../institutions/institutionContext'
import { MembersPanel } from '../members/MembersPanel'
import { AttendanceSettingsPanel } from '../attendance/AttendanceSettingsPanel'
import { getDefaultAppointmentMinutes, setDefaultAppointmentMinutes } from '../schedule/agendaApi'
import { sessionTypeEditorRoles } from '../schedule/appointmentsApi'
import { SessionTypesPanel } from '../schedule/SessionTypesPanel'
import { DocumentTypesPanel } from '../documents/DocumentTypesPanel'
import { ImportPanel } from '../import/ImportPanel'
import { VitalRangesPanel } from '../nursing/VitalRangesPanel'
import { formatMinutes } from '../schedule/agendaRules'
import { HolidaysPanel, SiteBlocksPanel } from '../schedule/AgendaSettingsPanels'
import { agendaManagerRoles } from '../schedule/blocksApi'

/**
 * Configuración de la institución. Usuarios, módulos y duración de los turnos: solo Dirección.
 * Tipos de sesión: también Coordinación y Administración. Feriados y cierres de sede: también Recepción.
 * La base lo garantiza; acá solo se refleja.
 */
export function SettingsPage() {
  const { current } = useInstitution()
  const [toast, setToast] = useState<string | null>(null)

  useEffect(() => {
    if (toast === null) return
    const timer = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(timer)
  }, [toast])

  const isDirector = current.roles.some((role) => role.code === 'director')
  const canEditSessionTypes = current.roles.some((role) => sessionTypeEditorRoles.includes(role.code))
  const canManageAgenda = current.roles.some((role) => agendaManagerRoles.includes(role.code))

  if (!isDirector && !canEditSessionTypes && !canManageAgenda) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Configuración</h1>
        <p className="mt-2 text-ink-2">Esta sección es para Dirección, Coordinación, Administración y Recepción.</p>
      </section>
    )
  }

  return (
    <section className="flex flex-col gap-5">
      <div>
        <h1 className="text-[1.6rem] font-semibold">Configuración</h1>
        <p className="mt-1 text-ink-2">{current.name}</p>
      </div>
      {isDirector && <MembersPanel onDone={setToast} />}
      {isDirector && <AppointmentDurationPanel onDone={setToast} />}
      {isDirector && <AttendanceSettingsPanel onDone={setToast} />}
      {canEditSessionTypes && <SessionTypesPanel onDone={setToast} />}
      {isDirector && <DocumentTypesPanel onDone={setToast} />}
      {isDirector && <ImportPanel />}
      {isDirector && <VitalRangesPanel onDone={setToast} />}
      {canManageAgenda && <HolidaysPanel onDone={setToast} />}
      {canManageAgenda && <SiteBlocksPanel onDone={setToast} />}
      {isDirector && <ModulesPanel />}
      {toast !== null && (
        <p role="status" className="fixed bottom-4 left-1/2 z-30 w-[min(90vw,420px)] -translate-x-1/2 rounded-control bg-ink px-4 py-3 text-white">
          {toast}
        </p>
      )}
    </section>
  )
}

/** Módulos de la institución (ADR 0003). Solo lectura: los cambia IPL. */
function ModulesPanel() {
  const { current } = useInstitution()
  const modules = useQuery({
    queryKey: ['modules-catalog'],
    queryFn: async () => {
      const { data, error } = await supabase.from('module').select('code, name, description').order('sort_order')
      if (error !== null) throw error
      return data
    },
  })

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Módulos</h2>
        <p className="text-[0.84rem] text-ink-3">Para sumar o quitar un módulo, hablá con IPL.</p>
      </header>
      {modules.isError ? (
        <div className="p-4">
          <Notice tone="danger">No pudimos cargar los módulos. Revisá tu conexión y volvé a intentar.</Notice>
        </div>
      ) : modules.isPending ? (
        <p role="status" className="p-4 text-ink-3">
          Cargando…
        </p>
      ) : (
        <ul>
          {modules.data.map((module) => {
            const active = module.code === 'core' || current.modules.includes(module.code)
            return (
              <li key={module.code} className="flex items-start justify-between gap-4 border-b border-line px-4 py-3 last:border-b-0 sm:px-5">
                <div>
                  <p className="font-semibold">{module.name}</p>
                  <p className="text-[0.84rem] text-ink-3">{module.description}</p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[0.75rem] font-semibold ${active ? 'bg-ok-soft text-ok' : 'bg-sunk text-ink-3'}`}
                >
                  {active ? 'Activo' : 'No contratado'}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Duración de los turnos de la clínica (ADR 0008). Cada profesional puede tener la suya en su ficha. */
function AppointmentDurationPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const minutes = useQuery({
    queryKey: ['default-appointment-minutes', current.id],
    queryFn: () => getDefaultAppointmentMinutes(current.id),
  })
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mutation = useMutation({
    mutationFn: (next: number) => setDefaultAppointmentMinutes(current.id, next),
    onSuccess: (_d, next) => {
      setValue('')
      void queryClient.invalidateQueries({ queryKey: ['default-appointment-minutes', current.id] })
      void queryClient.invalidateQueries({ queryKey: ['availability', current.id] })
      onDone(`Listo: los turnos ahora duran ${formatMinutes(next)}.`)
    },
  })

  const submit = () => {
    const next = Number(value)
    if (!/^\d+$/.test(value.trim()) || next < 5 || next > 480) {
      setError('Escribí una duración entre 5 y 480 minutos.')
      return
    }
    setError(null)
    mutation.mutate(next)
  }

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Duración de los turnos</h2>
      </header>
      <div className="flex flex-col gap-3 px-4 py-4 sm:px-5">
        {minutes.isError ? (
          <Notice tone="danger">{minutes.error.message}</Notice>
        ) : (
          <p className="text-ink-2">
            Hoy los turnos duran{' '}
            <strong className="font-semibold text-ink">{minutes.data === undefined ? '…' : formatMinutes(minutes.data)}</strong>. Vale para los profesionales que
            no tienen una duración propia en su ficha. Al cambiarla, la agenda cambia al instante.
          </p>
        )}
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
          noValidate
        >
          <div className="w-[200px]">
            <FormField
              id="defaultMinutes"
              label="Nueva duración, en minutos"
              error={error ?? undefined}
              inputProps={{ type: 'number', inputMode: 'numeric', min: 5, max: 480, step: 5, value, onChange: (e) => setValue(e.target.value) }}
            />
          </div>
          <button type="submit" disabled={mutation.isPending || value === ''} className={`px-4 ${primaryButtonClass}`}>
            {mutation.isPending ? 'Guardando…' : 'Cambiar duración'}
          </button>
        </form>
        {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      </div>
    </section>
  )
}
