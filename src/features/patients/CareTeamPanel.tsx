import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { careTeamSchema, endCareTeamSchema, type CareTeamValues, type EndCareTeamValues } from '../professionals/professionalForms'
import {
  disciplineColorClass,
  professionalListName,
  professionalName,
  teamRoleHelp,
  teamRoleLabel,
  teamRoleLabels,
  teamRoleOrder,
  teamRoles,
} from '../professionals/professionalRules'
import {
  addCareTeamMember,
  endCareTeamMember,
  listCareTeam,
  listProfessionals,
  professionalEditorRoles,
  type CareTeamMember,
} from '../professionals/professionalsApi'
import { formatDate, todayInMendoza } from './patientRules'

type Dialog = { kind: 'add' } | { kind: 'end'; member: CareTeamMember } | null

/** "Del 15/11/2026 al 03/12/2026". valid_to es el día en que dejó de integrarlo. */
function pastPeriod(validFrom: string, validTo: string): string {
  if (validTo === validFrom) return `Solo el ${formatDate(validFrom)}`
  const last = new Date(`${validTo}T12:00:00Z`)
  last.setUTCDate(last.getUTCDate() - 1)
  return `Del ${formatDate(validFrom)} al ${formatDate(last.toISOString().slice(0, 10))}`
}

/**
 * Equipo tratante del paciente (flujo 03). Define quién ve su historia clínica: sumar o quitar a alguien
 * es un cambio de permisos, se hace con funciones del servidor y queda en la auditoría.
 */
export function CareTeamPanel({ patientId, patientName }: { patientId: string; patientName: string }) {
  const { current } = useInstitution()
  const canEdit = current.roles.some((role) => professionalEditorRoles.includes(role.code))
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const queryClient = useQueryClient()

  const team = useQuery({ queryKey: ['care-team', current.id, patientId], queryFn: () => listCareTeam(current.id, patientId) })
  const active = (team.data ?? []).filter((m) => m.valid_to === null).sort((a, b) => teamRoleOrder(a.team_role) - teamRoleOrder(b.team_role))
  const past = (team.data ?? []).filter((m) => m.valid_to !== null)

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['care-team', current.id, patientId] })
    void queryClient.invalidateQueries({ queryKey: ['professional-patients', current.id] })
  }

  return (
    <Panel
      title="Equipo tratante"
      action={
        canEdit ? (
          <button type="button" onClick={() => setDialog({ kind: 'add' })} className={secondaryButtonClass}>
            Sumar profesional
          </button>
        ) : undefined
      }
    >
      {notice !== null && (
        <div className="mb-3">
          <Notice tone="ok">{notice}</Notice>
        </div>
      )}
      {team.isError ? (
        <Notice tone="danger">{team.error.message}</Notice>
      ) : team.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : (
        <>
          {active.length === 0 ? (
            <Notice tone="warn">Sin equipo tratante. Sumá al Profesional a cargo: hasta entonces, ningún profesional ve a este paciente.</Notice>
          ) : (
            <ul className="-my-2">
              {active.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line py-2.5 last:border-b-0">
                  <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${disciplineColorClass(m.professional?.discipline?.code)}`} />
                  <div className="min-w-[160px] flex-1">
                    <p className="font-semibold">
                      {m.professional !== null && (
                        <Link to={`/profesionales/${m.professional.id}`} className="hover:underline">
                          {professionalName(m.professional)}
                        </Link>
                      )}
                      {m.team_role === 'lead' && (
                        <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[0.72rem] font-semibold text-primary">A cargo</span>
                      )}
                    </p>
                    <p className="text-[0.86rem] text-ink-2">
                      {m.professional?.discipline?.name} · {teamRoleLabel(m.team_role)} · desde {formatDate(m.valid_from)}
                    </p>
                  </div>
                  {canEdit && (
                    <button type="button" onClick={() => setDialog({ kind: 'end', member: m })} className={tertiaryButtonClass}>
                      Quitar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <details className="mt-4">
              <summary className="cursor-pointer text-[0.88rem] font-semibold text-primary">Integrantes anteriores ({past.length})</summary>
              <ul className="mt-2 flex flex-col gap-2 opacity-65">
                {past.map((m) => (
                  <li key={m.id} className="border-l-[3px] border-line pl-3 text-[0.88rem]">
                    <p className="font-semibold">
                      {m.professional !== null && professionalName(m.professional)}
                      <span className="font-normal text-ink-2"> · {teamRoleLabel(m.team_role)}</span>
                    </p>
                    <p className="text-ink-3">
                      {pastPeriod(m.valid_from, m.valid_to as string)}
                      {m.end_reason !== null && ` · ${m.end_reason}`}
                    </p>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}

      <Modal title="Sumar profesional al equipo" open={dialog?.kind === 'add'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'add' && <AddMemberForm patientId={patientId} active={active} onDone={done} />}
      </Modal>
      <Modal title="Quitar del equipo" open={dialog?.kind === 'end'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'end' && <EndMemberForm member={dialog.member} patientName={patientName} onDone={done} />}
      </Modal>
    </Panel>
  )
}

function AddMemberForm({ patientId, active, onDone }: { patientId: string; active: CareTeamMember[]; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const professionals = useQuery({ queryKey: ['professionals', current.id], queryFn: () => listProfessionals(current.id) })
  const hasLead = active.some((m) => m.team_role === 'lead')
  const inTeam = new Set(active.map((m) => m.professional?.id))
  const options = (professionals.data ?? []).filter((p) => !inTeam.has(p.id))
  const { register, handleSubmit, formState } = useForm<CareTeamValues>({
    resolver: schemaResolver(careTeamSchema(today)),
    defaultValues: { professionalId: '', teamRole: hasLead ? 'treating' : 'lead', validFrom: today },
  })
  const mutation = useMutation({
    mutationFn: (values: CareTeamValues) => addCareTeamMember(current.id, patientId, values),
    onSuccess: (_d, values) => {
      const p = options.find((o) => o.id === values.professionalId)
      onDone(`Sumamos a ${p !== undefined ? professionalName(p) : 'el profesional'} como ${teamRoleLabels[values.teamRole].toLowerCase()}.`)
    },
  })
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="professionalId" className="text-[0.84rem] font-semibold">
          Profesional
        </label>
        <select id="professionalId" {...register('professionalId')} aria-invalid={errors.professionalId !== undefined} className={selectClass}>
          <option value="">{professionals.isPending ? 'Cargando…' : 'Elegí uno'}</option>
          {options.map((p) => (
            <option key={p.id} value={p.id}>
              {professionalListName(p)} ({p.discipline?.name})
            </option>
          ))}
        </select>
        {errors.professionalId && <p className="text-[0.84rem] text-danger">{errors.professionalId.message}</p>}
      </div>
      <fieldset>
        <legend className="text-[0.84rem] font-semibold">Rol en el equipo</legend>
        <div className="mt-2 flex flex-col gap-2">
          {teamRoles.map((role) => {
            const blocked = role === 'lead' && hasLead
            return (
              <label
                key={role}
                className={`flex min-h-10 items-start gap-2 rounded-control border border-line px-3 py-2 has-checked:border-primary has-checked:bg-primary-soft ${blocked ? 'opacity-65' : ''}`}
              >
                <input type="radio" value={role} disabled={blocked} {...register('teamRole')} className="mt-1 size-4 accent-primary" />
                <span>
                  <span className="font-semibold">{teamRoleLabels[role]}</span>
                  <span className="block text-[0.84rem] text-ink-2">{blocked ? 'Ya hay uno. Para cambiarlo, quitá primero al actual.' : teamRoleHelp[role]}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>
      <FormField id="validFrom" label="Integra el equipo desde" error={errors.validFrom?.message} inputProps={{ type: 'date', max: today, ...register('validFrom') }} />
      <p className="text-[0.8rem] text-ink-3">Desde ahora ve a este paciente y, cuando exista, su historia clínica. Queda en la auditoría.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Sumar al equipo'}
      </button>
    </form>
  )
}

function EndMemberForm({ member, patientName, onDone }: { member: CareTeamMember; patientName: string; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const name = member.professional !== null ? professionalName(member.professional) : 'Esta persona'
  const { register, handleSubmit } = useForm<EndCareTeamValues>({ resolver: schemaResolver(endCareTeamSchema), defaultValues: { reason: '' } })
  const mutation = useMutation({
    mutationFn: (values: EndCareTeamValues) => endCareTeamMember(current.id, member.id, values.reason),
    onSuccess: () => onDone(`Quitamos a ${name} del equipo.`),
  })

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((values) => mutation.mutate(values))} noValidate>
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{name}</strong> deja de integrar el equipo de {patientName} desde hoy y deja de verlo. Lo que ya registró
        sigue en el sistema, con su nombre.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="reason" className="text-[0.84rem] font-semibold">
          Motivo (opcional)
        </label>
        <textarea id="reason" rows={2} {...register('reason')} className="rounded-control border border-line bg-surface px-3 py-2 text-ink" />
        <p className="text-[0.8rem] text-ink-3">Queda en el historial del equipo y en la auditoría.</p>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Quitando…' : 'Quitar del equipo'}
      </button>
    </form>
  )
}
