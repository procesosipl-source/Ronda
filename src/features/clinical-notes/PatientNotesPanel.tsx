import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { formatLicense } from '../professionals/professionalRules'
import { listCareTeam } from '../professionals/professionalsApi'
import { getMyProfessional } from '../schedule/agendaApi'
import { formatLongDay, mendozaDateTime } from '../schedule/agendaRules'
import { listPatientNotes, type ClinicalNote } from './clinicalNotesApi'
import { clinicalReaderRoles, shortHash, sortNotes } from './clinicalNoteRules'
import { NoteEditor } from './NoteEditor'

const shownAtFirst = 5

/**
 * Evoluciones del paciente (flujo 08, ADR 0014): las firmadas, que no cambian más, y los borradores propios.
 * La base decide qué ve cada uno; acá solo se muestra.
 */
export function PatientNotesPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const reads = current.roles.some((role) => clinicalReaderRoles.includes(role.code))
  const isProfessional = current.roles.some((role) => role.code === 'professional')
  const [editing, setEditing] = useState<{ note: ClinicalNote | null } | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const notes = useQuery({
    queryKey: ['clinical-notes', current.id, patientId],
    enabled: reads,
    queryFn: () => listPatientNotes(current.id, patientId),
  })
  const mine = useQuery({
    queryKey: ['my-professional', current.id, userId],
    enabled: isProfessional && userId !== '',
    queryFn: () => getMyProfessional(current.id, userId),
  })
  const team = useQuery({
    queryKey: ['care-team', current.id, patientId],
    enabled: isProfessional,
    queryFn: () => listCareTeam(current.id, patientId),
  })

  useEffect(() => {
    if (message === null) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  if (!reads) return null

  // Escribe quien integra hoy el equipo tratante (la base lo vuelve a controlar).
  const canWrite = mine.data != null && (team.data ?? []).some((m) => m.valid_to === null && m.professional?.id === mine.data?.id)
  const sorted = sortNotes(notes.data ?? [])
  const visible = showAll ? sorted : sorted.slice(0, shownAtFirst)

  return (
    <Panel
      title="Evoluciones"
      action={
        canWrite ? (
          <button type="button" onClick={() => setEditing({ note: null })} className={secondaryButtonClass}>
            Nueva evolución
          </button>
        ) : undefined
      }
    >
      {message !== null && (
        <div className="mb-3">
          <Notice tone="ok">{message}</Notice>
        </div>
      )}
      {notes.isError ? (
        <Notice tone="danger">{notes.error.message}</Notice>
      ) : notes.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : sorted.length === 0 ? (
        <p className="text-ink-2">{canWrite ? 'Todavía no hay evoluciones. Escribí la primera con "Nueva evolución".' : 'Todavía no hay evoluciones firmadas.'}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-3">
            {visible.map((n) => (
              <li key={n.id}>{n.signed_at === null ? <DraftCard note={n} onContinue={() => setEditing({ note: n })} /> : <SignedCard note={n} />}</li>
            ))}
          </ul>
          {sorted.length > shownAtFirst && (
            <button type="button" onClick={() => setShowAll(!showAll)} className="self-start text-[0.88rem] font-semibold text-primary hover:underline">
              {showAll ? 'Ver menos' : `Ver las ${sorted.length} evoluciones`}
            </button>
          )}
        </div>
      )}

      <Modal title={editing?.note != null ? 'Continuar borrador' : 'Nueva evolución'} open={editing !== null} onClose={() => setEditing(null)}>
        {editing !== null && (
          <NoteEditor
            patientId={patientId}
            context={
              editing.note === null
                ? 'Registro sin turno · hoy'
                : `${editing.note.appointment_id === null ? 'Registro sin turno' : 'Sesión'} del ${formatLongDay(editing.note.session_date).toLowerCase()}`
            }
            noteId={editing.note?.id ?? null}
            initialBody={editing.note?.body ?? ''}
            appointmentId={editing.note?.appointment_id ?? null}
            onDone={(text) => {
              setEditing(null)
              setMessage(text)
            }}
          />
        )}
      </Modal>
    </Panel>
  )
}

function DraftCard({ note, onContinue }: { note: ClinicalNote; onContinue: () => void }) {
  return (
    <article className="rounded-control border border-dashed border-line bg-sunk px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.88rem] font-semibold">
          {formatLongDay(note.session_date)} <span className="ml-1 rounded-full bg-warn-soft px-2 py-0.5 text-[0.75rem] text-warn">Borrador sin firmar</span>
        </p>
        <button type="button" onClick={onContinue} className="text-[0.84rem] font-semibold text-primary hover:underline">
          Continuar
        </button>
      </div>
      <p className="mt-1 line-clamp-2 text-[0.88rem] whitespace-pre-wrap text-ink-2">{note.body}</p>
      <p className="mt-1 text-[0.78rem] text-ink-3">Solo lo ves vos. No cuenta como evolución hasta que lo firmes.</p>
    </article>
  )
}

function SignedCard({ note }: { note: ClinicalNote }) {
  const signed = mendozaDateTime(note.signed_at as string)
  const license = formatLicense({ license_kind: note.signed_license_kind, license_province: note.signed_license_province, license_number: note.signed_license_number })
  return (
    <article className="border-b border-line pb-3 last:border-b-0 last:pb-0">
      <p className="font-semibold">
        {formatLongDay(note.session_date)}
        {note.appointment_id === null && <span className="ml-2 text-[0.8rem] font-normal text-ink-3">Registro sin turno</span>}
      </p>
      <p className="text-[0.84rem] text-ink-2">
        {note.signed_professional_name}
        {note.signed_discipline_name !== null && ` · ${note.signed_discipline_name}`} · {license}
      </p>
      <p className="mt-2 text-[0.94rem] whitespace-pre-wrap">{note.body}</p>
      <p className="mt-2 text-[0.78rem] text-ink-3">
        Firmada el {formatLongDay(signed.date).toLowerCase()} a las {signed.time} · huella {shortHash(note.content_hash)}
      </p>
    </article>
  )
}
