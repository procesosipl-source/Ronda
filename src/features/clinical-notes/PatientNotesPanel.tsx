import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { formatLicense } from '../professionals/professionalRules'
import { listCareTeam } from '../professionals/professionalsApi'
import { getMyProfessional } from '../schedule/agendaApi'
import { formatLongDay, mendozaDateTime } from '../schedule/agendaRules'
import { discardDraft, listPatientAddenda, listPatientNotes, type ClinicalNote, type ClinicalNoteAddendum } from './clinicalNotesApi'
import { addendaByNote, clinicalReaderRoles, shortHash, sortNotes } from './clinicalNoteRules'
import { NoteEditor } from './NoteEditor'

const shownAtFirst = 5

type Editing = { kind: 'note'; note: ClinicalNote | null } | { kind: 'addendum'; note: ClinicalNote; draft: ClinicalNoteAddendum | null }

/**
 * Evoluciones del paciente (flujo 08, ADR 0014 y 0015): las firmadas, que no cambian más, con sus adendas debajo,
 * y los borradores propios. La base decide qué ve cada uno; acá solo se muestra.
 * `ownOnly`: quien dejó el equipo tratante ve solo las que firmó.
 */
export function PatientNotesPanel({ patientId, ownOnly = false }: { patientId: string; ownOnly?: boolean }) {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const reads = current.roles.some((role) => clinicalReaderRoles.includes(role.code))
  const isProfessional = current.roles.some((role) => role.code === 'professional')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)

  const notes = useQuery({
    queryKey: ['clinical-notes', current.id, patientId],
    enabled: reads,
    queryFn: () => listPatientNotes(current.id, patientId),
  })
  const addenda = useQuery({
    queryKey: ['clinical-note-addenda', current.id, patientId],
    enabled: reads,
    queryFn: () => listPatientAddenda(current.id, patientId),
  })
  const mine = useQuery({
    queryKey: ['my-professional', current.id, userId],
    enabled: isProfessional && userId !== '' && !ownOnly,
    queryFn: () => getMyProfessional(current.id, userId),
  })
  const team = useQuery({
    queryKey: ['care-team', current.id, patientId],
    enabled: isProfessional && !ownOnly,
    queryFn: () => listCareTeam(current.id, patientId),
  })

  useEffect(() => {
    if (message === null) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  if (!reads) return null

  // Escribe quien integra hoy el equipo tratante (la base lo vuelve a controlar).
  const canWrite = !ownOnly && mine.data != null && (team.data ?? []).some((m) => m.valid_to === null && m.professional?.id === mine.data?.id)
  const sorted = sortNotes(notes.data ?? [])
  const visible = showAll ? sorted : sorted.slice(0, shownAtFirst)
  const byNote = addendaByNote(addenda.data ?? [])
  const error = notes.error ?? addenda.error

  return (
    <Panel
      title="Evoluciones"
      action={
        canWrite ? (
          <button type="button" onClick={() => setEditing({ kind: 'note', note: null })} className={secondaryButtonClass}>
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
      {error !== null ? (
        <Notice tone="danger">{error.message}</Notice>
      ) : notes.isPending || addenda.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : sorted.length === 0 ? (
        <p className="text-ink-2">{canWrite ? 'Todavía no hay evoluciones. Escribí la primera con "Nueva evolución".' : 'Todavía no hay evoluciones firmadas.'}</p>
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-3">
            {visible.map((n) => (
              <li key={n.id}>
                {n.signed_at === null ? (
                  <DraftCard note={n} orphaned={ownOnly} onContinue={() => setEditing({ kind: 'note', note: n })} onDiscarded={setMessage} />
                ) : (
                  <SignedCard
                    note={n}
                    addenda={byNote.get(n.id)?.signed ?? []}
                    draft={byNote.get(n.id)?.draft ?? null}
                    // Agrega adendas solo quien firmó la evolución, aunque ya no integre el equipo (la base lo vuelve a controlar).
                    onAddendum={isProfessional && n.signed_by === userId ? (draft) => setEditing({ kind: 'addendum', note: n, draft }) : undefined}
                  />
                )}
              </li>
            ))}
          </ul>
          {sorted.length > shownAtFirst && (
            <button type="button" onClick={() => setShowAll(!showAll)} className="self-start text-[0.88rem] font-semibold text-primary hover:underline">
              {showAll ? 'Ver menos' : `Ver las ${sorted.length} evoluciones`}
            </button>
          )}
        </div>
      )}

      <Modal title={modalTitle(editing)} open={editing !== null} onClose={() => setEditing(null)}>
        {editing?.kind === 'note' && (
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
        {editing?.kind === 'addendum' && (
          <NoteEditor
            patientId={patientId}
            addendumTo={editing.note.id}
            context={`Adenda a tu evolución del ${formatLongDay(editing.note.session_date).toLowerCase()}:`}
            quote={editing.note.body}
            noteId={editing.draft?.id ?? null}
            initialBody={editing.draft?.body ?? ''}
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

function modalTitle(editing: Editing | null): string {
  if (editing === null) return ''
  if (editing.kind === 'addendum') return editing.draft === null ? 'Agregar adenda' : 'Continuar adenda'
  return editing.note === null ? 'Nueva evolución' : 'Continuar borrador'
}

/**
 * Borrador propio. Si su autor ya no integra el equipo tratante (`orphaned`), no lo puede seguir ni firmar: solo descartarlo.
 */
function DraftCard({ note, onContinue, orphaned, onDiscarded }: { note: ClinicalNote; onContinue: () => void; orphaned: boolean; onDiscarded: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const discard = useMutation({
    mutationFn: () => discardDraft(current.id, note.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['clinical-notes', current.id] })
      void queryClient.invalidateQueries({ queryKey: ['pending-notes', current.id] })
      onDiscarded('Descartamos el borrador.')
    },
  })
  return (
    <article className="rounded-control border border-dashed border-line bg-sunk px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.88rem] font-semibold">
          {formatLongDay(note.session_date)} <span className="ml-1 rounded-full bg-warn-soft px-2 py-0.5 text-[0.75rem] text-warn">Borrador sin firmar</span>
        </p>
        {orphaned ? (
          !confirming && (
            <button type="button" onClick={() => setConfirming(true)} className="text-[0.84rem] font-semibold text-primary hover:underline">
              Descartar
            </button>
          )
        ) : (
          <button type="button" onClick={onContinue} className="text-[0.84rem] font-semibold text-primary hover:underline">
            Continuar
          </button>
        )}
      </div>
      <p className="mt-1 line-clamp-2 text-[0.88rem] whitespace-pre-wrap text-ink-2">{note.body}</p>
      <p className="mt-1 text-[0.78rem] text-ink-3">
        {orphaned
          ? 'Ya no integrás el equipo tratante, así que este borrador no se puede firmar. Si no lo necesitás, descartalo.'
          : 'Solo lo ves vos. No cuenta como evolución hasta que lo firmes.'}
      </p>
      {confirming && (
        <div className="mt-2 flex flex-col gap-2 rounded-control bg-surface px-3 py-2" role="alert">
          <p className="text-[0.88rem] font-semibold">¿Descartás el borrador? No cuenta como evolución y deja de verse.</p>
          {discard.isError && <Notice tone="danger">{discard.error.message}</Notice>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className={tertiaryButtonClass}>
              Volver
            </button>
            <button type="button" disabled={discard.isPending} onClick={() => discard.mutate()} className={secondaryButtonClass}>
              {discard.isPending ? 'Descartando…' : 'Sí, descartar'}
            </button>
          </div>
        </div>
      )}
    </article>
  )
}

/** "Nombre · Disciplina · M.P. 1234 (Mendoza)", con los datos copiados al firmar. */
function signer(s: { signed_professional_name: string | null; signed_discipline_name: string | null; signed_license_kind: string | null; signed_license_province: string | null; signed_license_number: string | null }) {
  const license = formatLicense({ license_kind: s.signed_license_kind, license_province: s.signed_license_province, license_number: s.signed_license_number })
  return `${s.signed_professional_name ?? ''}${s.signed_discipline_name !== null ? ` · ${s.signed_discipline_name}` : ''} · ${license}`
}

function SignedCard(props: {
  note: ClinicalNote
  addenda: ClinicalNoteAddendum[]
  draft: ClinicalNoteAddendum | null
  onAddendum?: ((draft: ClinicalNoteAddendum | null) => void) | undefined
}) {
  const { note } = props
  const signed = mendozaDateTime(note.signed_at as string)
  return (
    <article className="border-b border-line pb-3 last:border-b-0 last:pb-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-semibold">
            {formatLongDay(note.session_date)}
            {note.appointment_id === null && <span className="ml-2 text-[0.8rem] font-normal text-ink-3">Registro sin turno</span>}
          </p>
          <p className="text-[0.84rem] text-ink-2">{signer(note)}</p>
        </div>
        {props.onAddendum !== undefined && props.draft === null && (
          <button type="button" onClick={() => props.onAddendum?.(null)} className="text-[0.84rem] font-semibold text-primary hover:underline">
            Agregar adenda
          </button>
        )}
      </div>
      <p className="mt-2 text-[0.94rem] whitespace-pre-wrap">{note.body}</p>
      <p className="mt-2 text-[0.78rem] text-ink-3">
        Firmada el {formatLongDay(signed.date).toLowerCase()} a las {signed.time} · huella {shortHash(note.content_hash)}
      </p>

      {(props.addenda.length > 0 || props.draft !== null) && (
        <ul className="mt-3 flex flex-col gap-2">
          {props.addenda.map((a) => {
            const at = mendozaDateTime(a.signed_at as string)
            return (
              <li key={a.id} className="rounded-control border-l-[3px] border-primary bg-sunk px-3 py-2">
                <p className="text-[0.84rem] font-semibold">
                  Adenda del {formatLongDay(at.date).toLowerCase()} a las {at.time}
                </p>
                <p className="mt-1 text-[0.9rem] whitespace-pre-wrap">{a.body}</p>
                <p className="mt-1 text-[0.78rem] text-ink-3">
                  {signer(a)} · huella {shortHash(a.content_hash)}
                </p>
              </li>
            )
          })}
          {props.draft !== null && (
            <li className="rounded-control border border-dashed border-line bg-sunk px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[0.84rem] font-semibold">
                  Adenda <span className="ml-1 rounded-full bg-warn-soft px-2 py-0.5 text-[0.75rem] text-warn">Borrador sin firmar</span>
                </p>
                {props.onAddendum !== undefined && (
                  <button type="button" onClick={() => props.onAddendum?.(props.draft)} className="text-[0.84rem] font-semibold text-primary hover:underline">
                    Continuar
                  </button>
                )}
              </div>
              <p className="mt-1 line-clamp-2 text-[0.88rem] whitespace-pre-wrap text-ink-2">{props.draft.body}</p>
              <p className="mt-1 text-[0.78rem] text-ink-3">Solo lo ves vos hasta que la firmes.</p>
            </li>
          )}
        </ul>
      )}
    </article>
  )
}
