import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { shortHash } from '../clinical-notes/clinicalNoteRules'
import { useInstitution } from '../institutions/institutionContext'
import { searchPatients } from '../patients/patientsApi'
import { displayName, formatDate, listName, todayInMendoza } from '../patients/patientRules'
import { ActivityForm } from './GroupsPage'
import { attendanceSummary, enrolledOn, markAll, scheduleLabel, signProblem, splitMarks, type Mark } from './groupRules'
import {
  endEnrollment,
  endGroupActivity,
  enrollPatient,
  getGroupActivity,
  groupManagerRoles,
  listEnrollments,
  listGroupSessions,
  saveGroupSession,
  signGroupSession,
  type GroupEnrollment,
  type GroupSession,
} from './groupsApi'

type Dialog =
  | { kind: 'edit' }
  | { kind: 'end' }
  | { kind: 'enroll' }
  | { kind: 'unenroll'; enrollment: GroupEnrollment }
  | { kind: 'session'; session: GroupSession | null }
  | null

/** Ficha de una actividad grupal (flujo 09): inscriptos y encuentros. La base decide qué ve y qué hace cada uno. */
export function GroupPage() {
  const { current } = useInstitution()
  const { activityId = '' } = useParams()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const activity = useQuery({ queryKey: ['group-activity', current.id, activityId], queryFn: () => getGroupActivity(current.id, activityId) })
  const enrollments = useQuery({ queryKey: ['group-enrollments', current.id, activityId], queryFn: () => listEnrollments(current.id, activityId) })

  const a = activity.data
  const isCoordinator = a != null && a.coordinator?.user_id === userId && current.roles.some((role) => role.code === 'professional')
  const canManage = current.roles.some((role) => groupManagerRoles.includes(role.code))
  const seesSessions = isCoordinator || current.roles.some((role) => role.code === 'director' || role.code === 'coordinator')
  const sessions = useQuery({
    queryKey: ['group-sessions', current.id, activityId],
    enabled: seesSessions,
    queryFn: () => listGroupSessions(current.id, activityId),
  })

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    for (const key of ['group-activity', 'group-enrollments', 'group-sessions', 'group-activities']) void queryClient.invalidateQueries({ queryKey: [key, current.id] })
    void queryClient.invalidateQueries({ queryKey: ['clinical-notes', current.id] })
  }

  if (activity.isError) return <Shell><Notice tone="danger">{activity.error.message}</Notice></Shell>
  if (activity.isPending) return <Shell><p role="status" className="text-ink-3">Cargando…</p></Shell>
  if (a == null) return <Shell><Notice tone="warn">No encontramos esta actividad, o no tenés acceso a ella.</Notice></Shell>

  const active = a.deleted_at === null
  const canEnroll = active && (canManage || isCoordinator)
  const current_ = (enrollments.data ?? []).filter((e) => e.valid_to === null)
  const past = (enrollments.data ?? []).filter((e) => e.valid_to !== null)
  const today = todayInMendoza()
  const todaySession = (sessions.data ?? []).find((s) => s.session_date === today)

  return (
    <Shell>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[1.6rem] font-semibold">{a.name}</h1>
        {!active && <span className="rounded-full bg-sunk px-2.5 py-0.5 text-[0.8rem] font-semibold text-ink-2">Finalizada</span>}
        {active && canManage && (
          <>
            <button type="button" onClick={() => setDialog({ kind: 'edit' })} className={secondaryButtonClass}>
              Editar
            </button>
            <button type="button" onClick={() => setDialog({ kind: 'end' })} className={tertiaryButtonClass}>
              Finalizar actividad
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-ink-2">
        {scheduleLabel(a.weekday, a.start_time)}
        {a.site !== null ? ` · ${a.site.name}` : ''} · Coordina {a.coordinator?.first_name} {a.coordinator?.last_name}
      </p>
      {notice !== null && (
        <div className="mt-3">
          <Notice tone="ok">{notice}</Notice>
        </div>
      )}

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel
          title={`Inscriptos (${current_.length})`}
          action={
            canEnroll ? (
              <button type="button" onClick={() => setDialog({ kind: 'enroll' })} className={secondaryButtonClass}>
                Inscribir paciente
              </button>
            ) : undefined
          }
        >
          {enrollments.isError ? (
            <Notice tone="danger">{enrollments.error.message}</Notice>
          ) : enrollments.isPending ? (
            <p role="status" className="text-ink-3">
              Cargando…
            </p>
          ) : current_.length === 0 ? (
            <p className="text-ink-2">Todavía no hay inscriptos.</p>
          ) : (
            <ul>
              {current_.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
                  <span>
                    <Link to={`/pacientes/${e.patient_id}`} className="font-semibold text-primary hover:underline">
                      {e.patient !== null ? listName(e.patient) : 'Paciente'}
                    </Link>
                    <span className="ml-2 text-[0.84rem] text-ink-3">desde el {formatDate(e.valid_from)}</span>
                  </span>
                  {(canManage || isCoordinator) && (
                    <button type="button" onClick={() => setDialog({ kind: 'unenroll', enrollment: e })} className={tertiaryButtonClass}>
                      Dar de baja
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <details className="mt-3 text-[0.88rem]">
              <summary className="cursor-pointer font-semibold text-ink-2">Bajas ({past.length})</summary>
              <ul className="mt-1">
                {past.map((e) => (
                  <li key={e.id} className="py-1 text-ink-2">
                    {e.patient !== null ? listName(e.patient) : 'Paciente'} · {formatDate(e.valid_from)} al {formatDate(e.valid_to as string)} · {e.end_reason}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </Panel>

        {seesSessions && (
          <Panel
            title="Encuentros"
            action={
              isCoordinator && active ? (
                <button type="button" onClick={() => setDialog({ kind: 'session', session: todaySession ?? null })} className={secondaryButtonClass}>
                  {todaySession === undefined ? 'Cargar encuentro' : 'Encuentro de hoy'}
                </button>
              ) : undefined
            }
          >
            {sessions.isError ? (
              <Notice tone="danger">{sessions.error.message}</Notice>
            ) : sessions.isPending ? (
              <p role="status" className="text-ink-3">
                Cargando…
              </p>
            ) : sessions.data.length === 0 ? (
              <p className="text-ink-2">{isCoordinator ? 'Todavía no hay encuentros. El día del grupo, tocá "Cargar encuentro".' : 'Todavía no hay encuentros.'}</p>
            ) : (
              <ul>
                {sessions.data.map((s) => (
                  <li key={s.id} className="border-b border-line py-2.5 last:border-b-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">
                        {formatDate(s.session_date)}
                        {s.signed_at === null && <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-[0.75rem] text-warn">Borrador sin firmar</span>}
                      </p>
                      {isCoordinator && s.signed_at === null && (
                        <button type="button" onClick={() => setDialog({ kind: 'session', session: s })} className={tertiaryButtonClass}>
                          Continuar
                        </button>
                      )}
                    </div>
                    <p className="text-[0.9rem]">{s.topic ?? 'Sin tema todavía'}</p>
                    <p className="text-[0.78rem] text-ink-3">
                      {attendanceSummary(s.attendance)}
                      {s.signed_at !== null ? ` · firmado por ${s.signed_professional_name ?? ''} · huella ${shortHash(s.content_hash)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>

      <Modal title="Editar actividad" open={dialog?.kind === 'edit'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'edit' && <ActivityForm activity={a} onDone={() => done('Guardamos los cambios.')} />}
      </Modal>
      <Modal title="Finalizar actividad" open={dialog?.kind === 'end'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'end' && <EndActivity activityId={a.id} name={a.name} onDone={done} />}
      </Modal>
      <Modal title="Inscribir paciente" open={dialog?.kind === 'enroll'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'enroll' && <EnrollForm activityId={a.id} enrolled={current_.map((e) => e.patient_id)} onDone={done} />}
      </Modal>
      <Modal title="Dar de baja del grupo" open={dialog?.kind === 'unenroll'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'unenroll' && <UnenrollForm enrollment={dialog.enrollment} onDone={done} />}
      </Modal>
      <Modal title="Encuentro" open={dialog?.kind === 'session'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'session' && (
          <SessionEditor activityId={a.id} session={dialog.session} enrollments={enrollments.data ?? []} onDone={done} />
        )}
      </Modal>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <section className="max-w-[1100px]">
      <Link to="/grupos" className={`-ml-3 ${tertiaryButtonClass}`}>
        ← Grupos y talleres
      </Link>
      <div className="mt-2">{children}</div>
    </section>
  )
}

function EndActivity({ activityId, name, onDone }: { activityId: string; name: string; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => endGroupActivity(current.id, activityId), onSuccess: () => onDone(`Finalizamos ${name}.`) })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">No se inscriben pacientes ni se cargan encuentros nuevos. Los inscriptos quedan dados de baja hoy. Los encuentros y las evoluciones se conservan.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Finalizando…' : 'Finalizar actividad'}
      </button>
    </div>
  )
}

function EnrollForm({ activityId, enrolled, onDone }: { activityId: string; enrolled: string[]; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [query, setQuery] = useState('')
  const results = useQuery({
    queryKey: ['patient-search', current.id, query],
    enabled: query.trim().length >= 2,
    queryFn: () => searchPatients(current.id, query),
  })
  const mutation = useMutation({
    mutationFn: (p: { id: string; name: string }) => enrollPatient(current.id, activityId, p.id).then(() => p.name),
    onSuccess: (name) => onDone(`Inscribimos a ${name}.`),
  })
  return (
    <div className="flex flex-col gap-3">
      <FormField id="enrollSearch" label="Buscar paciente" inputProps={{ autoComplete: 'off', value: query, placeholder: 'Nombre o DNI', onChange: (e) => setQuery(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      {results.isError && <Notice tone="danger">{results.error.message}</Notice>}
      <ul>
        {(results.data ?? []).map((p) => {
          const already = enrolled.includes(p.id)
          return (
            <li key={p.id} className="flex items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
              <span>
                {listName(p)} <span className="text-[0.84rem] text-ink-3">· {p.document_number}</span>
              </span>
              {already ? (
                <span className="text-[0.84rem] text-ink-3">Ya inscripto</span>
              ) : (
                <button type="button" disabled={mutation.isPending} onClick={() => mutation.mutate({ id: p.id, name: displayName(p) })} className={tertiaryButtonClass}>
                  Inscribir
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function UnenrollForm({ enrollment, onDone }: { enrollment: GroupEnrollment; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const name = enrollment.patient !== null ? displayName(enrollment.patient) : 'el paciente'
  const mutation = useMutation({ mutationFn: () => endEnrollment(current.id, enrollment.id, reason), onSuccess: () => onDone(`Dimos de baja a ${name} del grupo.`) })
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        mutation.mutate()
      }}
    >
      <p className="text-ink-2">La inscripción de {name} termina hoy. Sus encuentros y evoluciones se conservan.</p>
      <FormField id="unenrollReason" label="Motivo" inputProps={{ autoComplete: 'off', value: reason, onChange: (e) => setReason(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || reason.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Dando de baja…' : 'Dar de baja'}
      </button>
    </form>
  )
}

/**
 * Encuentro: asistencia con "Todos presentes" y corrección individual, tema y observación.
 * Guardar deja un borrador; firmar crea una evolución en la HC de cada presente y no se modifica más.
 */
function SessionEditor(props: { activityId: string; session: GroupSession | null; enrollments: GroupEnrollment[]; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const { session } = props
  const [date, setDate] = useState(session?.session_date ?? todayInMendoza())
  const [topic, setTopic] = useState(session?.topic ?? '')
  const [observation, setObservation] = useState(session?.observation ?? '')
  const [marks, setMarks] = useState<Record<string, Mark>>(() =>
    Object.fromEntries((session?.attendance ?? []).map((a) => [a.patient_id, a.present ? 'present' : 'absent'])),
  )
  const [confirming, setConfirming] = useState(false)
  const roster = enrolledOn(props.enrollments, date)
  const rosterIds = roster.map((e) => e.patient_id)
  const problem = signProblem(topic, rosterIds, marks)

  // Solo se mandan las marcas de quienes estaban inscriptos en esa fecha.
  const rosterMarks = Object.fromEntries(Object.entries(marks).filter(([id]) => rosterIds.includes(id)))
  const save = () =>
    saveGroupSession(current.id, { activityId: props.activityId, sessionDate: date, topic, observation, ...splitMarks(rosterMarks) })
  const saveMutation = useMutation({ mutationFn: save, onSuccess: () => props.onDone('Guardamos el borrador del encuentro.') })
  const signMutation = useMutation({
    mutationFn: async () => signGroupSession(current.id, await save()),
    onSuccess: (count) => props.onDone(count === 1 ? 'Firmamos el encuentro: 1 evolución en la historia clínica.' : `Firmamos el encuentro: ${count} evoluciones en las historias clínicas.`),
  })
  const error = saveMutation.error ?? signMutation.error

  return (
    <div className="flex flex-col gap-4">
      {session === null ? (
        <FormField id="sessionDate" label="Fecha del encuentro" inputProps={{ type: 'date', value: date, max: todayInMendoza(), onChange: (e) => setDate(e.target.value) }} />
      ) : (
        <p className="font-semibold">Encuentro del {formatDate(session.session_date)}</p>
      )}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[0.84rem] font-semibold">Asistencia ({roster.length} inscriptos)</span>
          <button type="button" onClick={() => setMarks({ ...marks, ...markAll(rosterIds, 'present') })} className={tertiaryButtonClass}>
            Todos presentes
          </button>
        </div>
        {roster.length === 0 ? (
          <p className="text-[0.88rem] text-ink-2">Nadie estaba inscripto en esa fecha.</p>
        ) : (
          <ul>
            {roster.map((e) => {
              const mark = marks[e.patient_id]
              return (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-1.5 last:border-b-0">
                  <span>{e.patient !== null ? listName(e.patient) : 'Paciente'}</span>
                  <span className="flex gap-1" role="group" aria-label="Asistencia">
                    {(['present', 'absent'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={mark === m}
                        onClick={() => setMarks({ ...marks, [e.patient_id]: m })}
                        className={`h-9 rounded-control border px-3 text-[0.84rem] font-semibold ${mark === m ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface hover:bg-sunk'}`}
                      >
                        {m === 'present' ? 'Presente' : 'Ausente'}
                      </button>
                    ))}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <FormField id="sessionTopic" label="Tema trabajado" inputProps={{ autoComplete: 'off', value: topic, onChange: (e) => setTopic(e.target.value) }} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="sessionObservation" className="text-[0.84rem] font-semibold">
          Observación del grupo
        </label>
        <textarea
          id="sessionObservation"
          rows={4}
          value={observation}
          onChange={(e) => setObservation(e.target.value)}
          className="rounded-control border border-line bg-surface px-3 py-2 font-clinical text-[1.02rem] text-ink"
        />
      </div>

      {error !== null && <Notice tone="danger">{error.message}</Notice>}
      {confirming ? (
        <div className="flex flex-col gap-2 rounded-control bg-sunk px-3 py-2" role="alert">
          <p className="font-semibold">
            ¿Firmás el encuentro? Se crea una evolución en la historia clínica de cada presente ({splitMarks(rosterMarks).present.length}) y no
            se puede modificar más.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className={tertiaryButtonClass}>
              Volver
            </button>
            <button type="button" disabled={signMutation.isPending} onClick={() => signMutation.mutate()} className={`px-4 ${primaryButtonClass}`}>
              {signMutation.isPending ? 'Firmando…' : 'Sí, firmar'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()} className={secondaryButtonClass}>
            {saveMutation.isPending ? 'Guardando…' : 'Guardar borrador'}
          </button>
          <button type="button" disabled={problem !== null} title={problem ?? undefined} onClick={() => setConfirming(true)} className={`px-4 ${primaryButtonClass}`}>
            Firmar encuentro
          </button>
        </div>
      )}
      {problem !== null && <p className="text-right text-[0.78rem] text-ink-3">{problem}</p>}
    </div>
  )
}
