import { useMutation, useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { selectClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { weekdayNames, weekdays } from '../professionals/professionalRules'
import { listProfessionals, listSites } from '../professionals/professionalsApi'
import { scheduleLabel } from './groupRules'
import { groupManagerRoles, listGroupActivities, saveGroupActivity, type GroupActivity } from './groupsApi'

/** Grupos y talleres (flujo 09): actividades estables con inscriptos y encuentros. */
export function GroupsPage() {
  const { current } = useInstitution()
  const canManage = current.roles.some((role) => groupManagerRoles.includes(role.code))
  const [adding, setAdding] = useState(false)
  const navigate = useNavigate()
  const activities = useQuery({ queryKey: ['group-activities', current.id], queryFn: () => listGroupActivities(current.id) })

  return (
    <section className="max-w-[1100px]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Grupos y talleres</h1>
          <p className="mt-1 text-ink-2">Cada grupo tiene sus inscriptos y sus encuentros. Al firmar un encuentro, cada presente recibe la evolución en su historia clínica.</p>
        </div>
        {canManage && (
          <button type="button" onClick={() => setAdding(true)} className={`px-4 ${primaryButtonClass}`}>
            Nueva actividad
          </button>
        )}
      </div>

      <div className="mt-4 rounded-card border border-line bg-surface shadow-card">
        {activities.isError ? (
          <div className="p-4">
            <Notice tone="danger">{activities.error.message}</Notice>
          </div>
        ) : activities.isPending ? (
          <p role="status" className="p-4 text-ink-3">
            Cargando…
          </p>
        ) : activities.data.length === 0 ? (
          <p className="p-4 text-ink-2">{canManage ? 'Todavía no hay actividades. Tocá "Nueva actividad" para crear la primera.' : 'No coordinás grupos ni atendés a pacientes inscriptos en alguno.'}</p>
        ) : (
          <ul>
            {activities.data.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 last:border-b-0 sm:px-5">
                <div>
                  <Link to={`/grupos/${a.id}`} className={`font-semibold hover:underline ${a.deleted_at === null ? 'text-primary' : 'text-ink-3'}`}>
                    {a.name}
                  </Link>
                  <p className="text-[0.84rem] text-ink-2">
                    {scheduleLabel(a.weekday, a.start_time)}
                    {a.site !== null ? ` · ${a.site.name}` : ''} · Coordina {a.coordinator?.first_name} {a.coordinator?.last_name}
                  </p>
                </div>
                {a.deleted_at !== null && <span className="rounded-full bg-sunk px-2 py-0.5 text-[0.75rem] text-ink-2">Finalizada</span>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal title="Nueva actividad" open={adding} onClose={() => setAdding(false)}>
        {adding && <ActivityForm onDone={(id) => void navigate(`/grupos/${id}`)} />}
      </Modal>
    </section>
  )
}

/** Alta o cambio de una actividad grupal. */
export function ActivityForm({ activity, onDone }: { activity?: GroupActivity | undefined; onDone: (id: string) => void }) {
  const { current } = useInstitution()
  const professionals = useQuery({ queryKey: ['professionals', current.id], queryFn: () => listProfessionals(current.id) })
  const sites = useQuery({ queryKey: ['sites', current.id], queryFn: () => listSites(current.id) })
  const [name, setName] = useState(activity?.name ?? '')
  const [professionalId, setProfessionalId] = useState(activity?.professional_id ?? '')
  const [siteId, setSiteId] = useState('')
  const [weekday, setWeekday] = useState(activity?.weekday?.toString() ?? '')
  const [startTime, setStartTime] = useState(activity?.start_time?.slice(0, 5) ?? '')
  const mutation = useMutation({
    mutationFn: () =>
      saveGroupActivity(current.id, {
        name,
        professionalId,
        siteId: siteId === '' ? null : siteId,
        weekday: weekday === '' ? null : Number(weekday),
        startTime: startTime === '' ? null : startTime,
        activityId: activity?.id,
      }),
    onSuccess: onDone,
  })

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        mutation.mutate()
      }}
    >
      <FormField id="groupName" label="Nombre" inputProps={{ autoComplete: 'off', value: name, placeholder: 'Por ejemplo: Grupo DBT de los martes', onChange: (e) => setName(e.target.value) }} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="groupCoordinator" className="text-[0.84rem] font-semibold">
          Quién lo coordina
        </label>
        <select id="groupCoordinator" value={professionalId} onChange={(e) => setProfessionalId(e.target.value)} className={selectClass}>
          <option value="">Elegí un profesional</option>
          {(professionals.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.last_name}, {p.first_name}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="groupWeekday" className="text-[0.84rem] font-semibold">
            Día
          </label>
          <select id="groupWeekday" value={weekday} onChange={(e) => setWeekday(e.target.value)} className={selectClass}>
            <option value="">Sin día fijo</option>
            {weekdays.map((d) => (
              <option key={d} value={d}>
                {weekdayNames[d]}
              </option>
            ))}
          </select>
        </div>
        <FormField id="groupTime" label="Hora" inputProps={{ type: 'time', value: startTime, onChange: (e) => setStartTime(e.target.value) }} />
      </div>
      {(sites.data ?? []).length > 1 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="groupSite" className="text-[0.84rem] font-semibold">
            Sede
          </label>
          <select id="groupSite" value={siteId} onChange={(e) => setSiteId(e.target.value)} className={selectClass}>
            <option value="">Sin sede</option>
            {(sites.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || name.trim() === '' || professionalId === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}
