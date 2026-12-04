import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { useInstitution } from '../institutions/institutionContext'
import { todayInMendoza } from '../patients/patientRules'
import { ProfessionalForm } from './ProfessionalForm'
import { disciplineColorClass, formatLicense, professionalListName, summarizeSchedule } from './professionalRules'
import { listAllSchedules, listProfessionals, professionalEditorRoles } from './professionalsApi'

/** Profesionales: quiénes atienden, con qué matrícula y en qué horarios (flujo 21). */
export function ProfessionalsPage() {
  const { current } = useInstitution()
  const navigate = useNavigate()
  const canEdit = current.roles.some((role) => professionalEditorRoles.includes(role.code))
  const [adding, setAdding] = useState(false)
  const location = useLocation()
  const notice = readNotice(location.state)
  const today = todayInMendoza()

  const professionals = useQuery({ queryKey: ['professionals', current.id], queryFn: () => listProfessionals(current.id) })
  const schedules = useQuery({ queryKey: ['schedules', current.id, 'all', today], queryFn: () => listAllSchedules(current.id, today) })

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Profesionales</h1>
          <p className="mt-1 text-ink-2">Quiénes atienden, con qué matrícula y en qué horarios. De los horarios sale la agenda.</p>
        </div>
        {canEdit && (
          <button type="button" onClick={() => setAdding(true)} className={`px-4 ${primaryButtonClass}`}>
            Agregar profesional
          </button>
        )}
      </div>

      {notice !== null && (
        <div className="mt-4">
          <Notice tone="ok">{notice}</Notice>
        </div>
      )}

      <div className="mt-4 overflow-x-auto rounded-card border border-line bg-surface shadow-card">
        {professionals.isError ? (
          <div className="p-4">
            <Notice tone="danger">{professionals.error.message}</Notice>
          </div>
        ) : professionals.isPending ? (
          <p role="status" className="p-4 text-ink-3">
            Cargando…
          </p>
        ) : professionals.data.length === 0 ? (
          <p className="p-4 text-ink-2">
            {canEdit ? 'Todavía no hay profesionales. Tocá "Agregar profesional" para cargar el primero.' : 'Todavía no hay profesionales cargados.'}
          </p>
        ) : (
          <table className="w-full min-w-[720px] text-left">
            <thead>
              <tr className="border-b border-line text-[0.8rem] text-ink-3">
                <th className="px-4 py-2.5 font-semibold sm:px-5">Profesional</th>
                <th className="px-3 py-2.5 font-semibold">Matrícula</th>
                <th className="px-3 py-2.5 font-semibold">Horarios</th>
                <th className="px-3 py-2.5 font-semibold">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {professionals.data.map((p) => {
                const lines = summarizeSchedule((schedules.data ?? []).filter((s) => s.professional_id === p.id))
                return (
                  <tr key={p.id} className="border-b border-line align-top last:border-b-0 hover:bg-sunk">
                    <td className="px-4 py-3 sm:px-5">
                      <Link to={`/profesionales/${p.id}`} className="font-semibold text-primary hover:underline">
                        {professionalListName(p)}
                      </Link>
                      <p className="mt-0.5 flex items-center gap-1.5 text-[0.84rem] text-ink-2">
                        <span aria-hidden="true" className={`size-2 rounded-full ${disciplineColorClass(p.discipline?.code)}`} />
                        {p.discipline?.name}
                      </p>
                    </td>
                    <td className="px-3 py-3 text-[0.9rem] tabular-nums">{formatLicense(p)}</td>
                    <td className="px-3 py-3 text-[0.88rem] text-ink-2 tabular-nums">
                      {lines.length === 0 ? <span className="text-ink-3">Sin horarios</span> : lines.map((line) => <p key={line}>{line}</p>)}
                    </td>
                    <td className="px-3 py-3 text-[0.88rem]">
                      {p.user !== null ? p.user.full_name : <span className="text-ink-3">Sin usuario</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <Modal title="Agregar profesional" open={adding} onClose={() => setAdding(false)}>
        {adding && <ProfessionalForm onDone={(id, notice) => void navigate(`/profesionales/${id}`, { state: { notice } })} />}
      </Modal>
    </section>
  )
}

function readNotice(state: unknown): string | null {
  if (typeof state === 'object' && state !== null && 'notice' in state && typeof state.notice === 'string') {
    return state.notice
  }
  return null
}
