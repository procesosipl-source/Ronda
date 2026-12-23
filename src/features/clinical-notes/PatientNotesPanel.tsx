import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { useInstitution } from '../institutions/institutionContext'
import { getStatusHistory } from '../patients/patientsApi'
import { disciplineColorClass, formatLicense } from '../professionals/professionalRules'
import { listCareTeam } from '../professionals/professionalsApi'
import { getMyProfessional } from '../schedule/agendaApi'
import { formatLongDay, mendozaDateTime } from '../schedule/agendaRules'
import { discardDraft, exportRecord, listPatientAddenda, listPatientNotes, recordRecordView, type ClinicalNote, type ClinicalNoteAddendum } from './clinicalNotesApi'
import { listPatientDocuments, openDocumentInNewTab, type PatientDocument } from '../documents/documentsApi'
import { addendaByNote, buildTimeline, clinicalReaderRoles, documentsFilter, firstOfTimeline, shortHash, sortNotes, timelineDisciplines, timelineSize } from './clinicalNoteRules'
import { NoteEditor } from './NoteEditor'

/** Registros de la HC que se ven al abrirla; el resto, con "Ver toda la historia clínica". */
const shownAtFirst = 10

type Editing = { kind: 'note'; note: ClinicalNote | null } | { kind: 'addendum'; note: ClinicalNote; draft: ClinicalNoteAddendum | null }

type StatusChange = Awaited<ReturnType<typeof getStatusHistory>>[number] & { date: string }

/**
 * Historia clínica del paciente (flujos 08 y 10, ADR 0014 a 0016): una sola línea de tiempo con las evoluciones firmadas,
 * que no cambian más, sus adendas debajo y los cambios de estado. Los borradores propios van aparte, arriba.
 * Al abrirla se registra en la auditoría; recién después se cargan los registros. La base decide qué ve cada uno.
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
  const [discipline, setDiscipline] = useState<string | null>(null)

  // Primero se registra que la abrió (ADR 0016). Cada vez que se abre el panel se vuelve a pedir: la base no repite el registro si fue hace poco.
  const view = useQuery({
    queryKey: ['clinical-record-view', current.id, patientId],
    enabled: reads,
    queryFn: () => recordRecordView(current.id, patientId),
    staleTime: Infinity,
    gcTime: 0,
  })
  const allowed = view.data === true

  const notes = useQuery({
    queryKey: ['clinical-notes', current.id, patientId],
    enabled: allowed,
    queryFn: () => listPatientNotes(current.id, patientId),
  })
  const addenda = useQuery({
    queryKey: ['clinical-note-addenda', current.id, patientId],
    enabled: allowed,
    queryFn: () => listPatientAddenda(current.id, patientId),
  })
  const history = useQuery({
    queryKey: ['patient-history', current.id, patientId],
    enabled: allowed && !ownOnly,
    queryFn: () => getStatusHistory(current.id, patientId),
  })
  // Documentos de la HC (flujo 24): en la línea de tiempo, por la fecha del papel. Los anulados se ven tachados.
  const documents = useQuery({
    queryKey: ['patient-documents', current.id, patientId],
    enabled: allowed && !ownOnly,
    queryFn: () => listPatientDocuments(current.id, patientId),
  })
  const [openError, setOpenError] = useState<string | null>(null)
  // Exportar a PDF (ADR 0019): la pestaña se abre en el mismo toque y el enlace llega después.
  const exporting = useMutation({
    mutationFn: async () => {
      const tab = window.open('', '_blank')
      try {
        const url = await exportRecord(current.id, patientId)
        if (tab !== null) tab.location.replace(url)
        else window.location.assign(url)
      } catch (error) {
        tab?.close()
        throw error
      }
    },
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
  const allNotes = notes.data ?? []
  const drafts = sortNotes(allNotes.filter((n) => n.signed_at === null))
  const changes: StatusChange[] = ownOnly ? [] : (history.data ?? []).map((c) => ({ ...c, date: mendozaDateTime(c.changed_at).date }))
  const disciplines = timelineDisciplines(allNotes)
  const recordDocuments = (documents.data ?? []).filter((d) => d.document_type?.is_clinical_record === true)
  const filters = recordDocuments.length > 0 ? [...disciplines, documentsFilter] : disciplines
  const timeline = buildTimeline(allNotes, changes, discipline !== null && filters.includes(discipline) ? discipline : null, recordDocuments)
  const total = timelineSize(timeline)
  const visible = showAll ? timeline : firstOfTimeline(timeline, shownAtFirst)
  const byNote = addendaByNote(addenda.data ?? [])
  const error = view.error ?? notes.error ?? addenda.error ?? history.error
  const loading = view.isPending || notes.isPending || addenda.isPending || (!ownOnly && history.isPending)

  return (
    <Panel
      title="Historia clínica"
      action={
        allowed && !ownOnly ? (
          <span className="flex flex-wrap gap-2">
            <button type="button" disabled={exporting.isPending} onClick={() => exporting.mutate()} className={secondaryButtonClass}>
              {exporting.isPending ? 'Armando el PDF…' : 'Bajar PDF'}
            </button>
            {canWrite && (
              <button type="button" onClick={() => setEditing({ kind: 'note', note: null })} className={secondaryButtonClass}>
                Nueva evolución
              </button>
            )}
          </span>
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
      ) : view.data === false ? (
        <Notice tone="danger">No podés ver la historia clínica de este paciente. El intento quedó registrado en la auditoría.</Notice>
      ) : loading ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {drafts.length > 0 && (
            <ul className="flex flex-col gap-2" aria-label="Tus borradores">
              {drafts.map((n) => (
                <li key={n.id}>
                  <DraftCard note={n} orphaned={ownOnly} onContinue={() => setEditing({ kind: 'note', note: n })} onDiscarded={setMessage} />
                </li>
              ))}
            </ul>
          )}

          {openError !== null && <Notice tone="danger">{openError}</Notice>}
          {exporting.isError && <Notice tone="danger">{exporting.error.message}</Notice>}
          {filters.length > 1 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar por disciplina">
              {[null, ...filters].map((d) => {
                const active = discipline === d
                return (
                  <button
                    key={d ?? 'todo'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setDiscipline(d)
                      setShowAll(false)
                    }}
                    className={`h-9 rounded-control border px-3 text-[0.88rem] font-semibold ${active ? 'border-primary bg-primary-soft text-primary' : 'border-line bg-surface hover:bg-sunk'}`}
                  >
                    {d === documentsFilter ? 'Documentos' : (d ?? 'Todo')}
                  </button>
                )
              })}
            </div>
          )}

          {total === 0 ? (
            <p className="text-ink-2">
              {canWrite ? 'Todavía no hay evoluciones. Escribí la primera con "Nueva evolución".' : 'Todavía no hay registros en la historia clínica.'}
            </p>
          ) : (
            <>
              <p className="text-[0.78rem] text-ink-3">Las evoluciones firmadas no se pueden editar. Las correcciones se agregan como adenda y quedan a la vista.</p>
              {visible.map((day) => (
                <section key={day.date} aria-label={dayLabel(day.date)}>
                  <h3 className="mb-1 text-[0.84rem] font-medium text-ink-3">{dayLabel(day.date)}</h3>
                  <ul className="flex flex-col">
                    {day.items.map((item) =>
                      item.kind === 'note' ? (
                        <li key={item.note.id} className="border-b border-line py-3 last:border-b-0">
                          <SignedCard
                            note={item.note}
                            addenda={byNote.get(item.note.id)?.signed ?? []}
                            draft={byNote.get(item.note.id)?.draft ?? null}
                            // Agrega adendas solo quien firmó la evolución, aunque ya no integre el equipo (la base lo vuelve a controlar).
                            onAddendum={
                              isProfessional && item.note.signed_by === userId ? (draft) => setEditing({ kind: 'addendum', note: item.note, draft }) : undefined
                            }
                          />
                        </li>
                      ) : item.kind === 'document' ? (
                        <li key={item.document.id} className="border-b border-line py-3 last:border-b-0">
                          <DocumentEntry document={item.document} onError={setOpenError} />
                        </li>
                      ) : (
                        <li key={item.change.id} className="border-b border-line py-3 last:border-b-0">
                          <StatusEntry change={item.change} />
                        </li>
                      ),
                    )}
                  </ul>
                </section>
              ))}
              {total > shownAtFirst && (
                <button type="button" onClick={() => setShowAll(!showAll)} className="self-start text-[0.88rem] font-semibold text-primary hover:underline">
                  {showAll ? 'Ver menos' : `Ver toda la historia clínica (${total} registros)`}
                </button>
              )}
            </>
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
    <article className="grid grid-cols-[4px_1fr] gap-3">
      <span aria-hidden="true" className={`rounded-sm ${note.group_session_id !== null ? 'bg-discipline-group' : disciplineColorClass(note.professional?.discipline?.code)}`} />
      <div className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{note.group_session_id !== null ? 'Encuentro grupal' : note.appointment_id === null ? 'Registro sin turno' : 'Sesión'}</p>
            <p className="text-[0.84rem] text-ink-2">{signer(note)}</p>
          </div>
          {props.onAddendum !== undefined && props.draft === null && (
            <button type="button" onClick={() => props.onAddendum?.(null)} className="text-[0.84rem] font-semibold text-primary hover:underline">
              Agregar adenda
            </button>
          )}
        </div>
        <p className="mt-2 max-w-[72ch] font-clinical text-[1.02rem] leading-relaxed whitespace-pre-wrap">{note.body}</p>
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
                  <p className="mt-1 font-clinical text-[0.98rem] whitespace-pre-wrap">{a.body}</p>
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
      </div>
    </article>
  )
}

/** "Lunes 10 de febrero", con el año si no es el actual. */
function dayLabel(date: string): string {
  const year = date.slice(0, 4)
  return year === mendozaDateTime(new Date().toISOString()).date.slice(0, 4) ? formatLongDay(date) : `${formatLongDay(date)} de ${year}`
}

/** Cambio de estado del paciente dentro de la línea de tiempo. */
function StatusEntry({ change }: { change: StatusChange }) {
  return (
    <article className="grid grid-cols-[4px_1fr] gap-3">
      <span aria-hidden="true" className="rounded-sm bg-line" />
      <div>
        <p className="text-[0.9rem]">
          <span className="font-semibold">Cambio de estado:</span> {change.from_status?.name ?? 'Alta del paciente'} → <span className="font-semibold">{change.to_status?.name}</span>
        </p>
        <p className="mt-0.5 text-[0.84rem] text-ink-2">
          {change.reason} · {change.changer?.full_name ?? 'Sistema'} a las {mendozaDateTime(change.changed_at).time}
        </p>
      </div>
    </article>
  )
}

/** Documento de la HC dentro de la línea de tiempo. Abrirlo queda en la auditoría (ADR 0017). */
function DocumentEntry({ document, onError }: { document: PatientDocument; onError: (message: string | null) => void }) {
  const { current } = useInstitution()
  const voided = document.deleted_at !== null
  const open = () => {
    onError(null)
    openDocumentInNewTab(current.id, document.id).catch((error: unknown) =>
      onError(error instanceof Error ? error.message : 'No pudimos abrir el documento.'),
    )
  }
  return (
    <article className="grid grid-cols-[4px_1fr] gap-3">
      <span aria-hidden="true" className="rounded-sm bg-ink-3" />
      <div>
        <p className="text-[0.9rem]">
          <span className="font-semibold">Documento:</span>{' '}
          <button type="button" onClick={open} className={`font-semibold hover:underline ${voided ? 'text-ink-3 line-through' : 'text-primary'}`}>
            {document.title}
          </button>
        </p>
        <p className="mt-0.5 text-[0.84rem] text-ink-2">
          {document.document_type?.name} · subido por {document.uploader?.full_name ?? 'alguien'}
          {voided ? ` · anulado: ${document.void_reason ?? ''}` : ''}
        </p>
      </div>
    </article>
  )
}
