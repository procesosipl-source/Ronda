import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { useAuth } from '../auth/authContext'
import { clinicalReaderRoles } from '../clinical-notes/clinicalNoteRules'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate, todayInMendoza } from '../patients/patientRules'
import { acceptAttribute, documentDateProblem, fileProblem, formatBytes, hiddenNotice, sortDocuments } from './documentRules'
import {
  hiddenClinicalDocumentCount,
  listDocumentTypes,
  listPatientDocuments,
  openDocumentInNewTab,
  uploadDocument,
  voidDocument,
  type PatientDocument,
} from './documentsApi'

type Dialog = { kind: 'upload' } | { kind: 'void'; document: PatientDocument } | null

/**
 * Documentos del paciente (flujo 24, ADR 0017). La base decide qué ve cada uno: los de la HC, quien lee la HC;
 * los administrativos, quien ve al paciente. A quien no ve los de la HC se le avisa cuántos hay.
 */
export function PatientDocumentsPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const auth = useAuth()
  const userId = auth.status === 'signedIn' ? auth.session.user.id : ''
  const isDirector = current.roles.some((role) => role.code === 'director')
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [openError, setOpenError] = useState<string | null>(null)

  const documents = useQuery({ queryKey: ['patient-documents', current.id, patientId], queryFn: () => listPatientDocuments(current.id, patientId) })
  const hidden = useQuery({ queryKey: ['patient-documents-hidden', current.id, patientId], queryFn: () => hiddenClinicalDocumentCount(current.id, patientId) })

  const done = (text: string) => {
    setDialog(null)
    setMessage(text)
    void queryClient.invalidateQueries({ queryKey: ['patient-documents', current.id, patientId] })
    void queryClient.invalidateQueries({ queryKey: ['patient-documents-hidden', current.id, patientId] })
  }

  const open = (document: PatientDocument) => {
    setOpenError(null)
    openDocumentInNewTab(current.id, document.id).catch((error: unknown) =>
      setOpenError(error instanceof Error ? error.message : 'No pudimos abrir el documento.'),
    )
  }

  const list = sortDocuments(documents.data ?? [])
  const notice = hiddenNotice(hidden.data ?? 0)

  return (
    <Panel
      title="Documentos"
      action={
        <button type="button" onClick={() => setDialog({ kind: 'upload' })} className={secondaryButtonClass}>
          Subir documento
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        {message !== null && <Notice tone="ok">{message}</Notice>}
        {openError !== null && <Notice tone="danger">{openError}</Notice>}
        {notice !== null && <Notice tone="warn">{notice}</Notice>}
        {documents.isError ? (
          <Notice tone="danger">{documents.error.message}</Notice>
        ) : documents.isPending ? (
          <p role="status" className="text-ink-3">
            Cargando…
          </p>
        ) : list.length === 0 ? (
          <p className="text-ink-2">Todavía no hay documentos. Subí uno desde la PC o sacá una foto con el celular.</p>
        ) : (
          <ul aria-label="Documentos del paciente">
            {list.map((d) => {
              const voided = d.deleted_at !== null
              const canVoid = !voided && (d.created_by === userId || isDirector)
              return (
                <li key={d.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-line py-2.5 last:border-b-0">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => open(d)}
                      className={`text-left font-semibold hover:underline ${voided ? 'text-ink-3 line-through' : 'text-primary'}`}
                    >
                      {d.title}
                    </button>
                    <p className="text-[0.84rem] text-ink-2">
                      {d.document_type?.name} · {formatDate(d.document_date)}
                      {d.document_type?.is_clinical_record ? ' · Historia clínica' : ' · Administrativo'}
                    </p>
                    <p className="text-[0.78rem] text-ink-3">
                      {d.mime_type === 'application/pdf' ? 'PDF' : 'Imagen'} de {formatBytes(d.size_bytes)} · subido por {d.uploader?.full_name ?? 'alguien'} el {formatDate(d.created_at.slice(0, 10))}
                    </p>
                    {voided && (
                      <p className="text-[0.78rem] text-danger">
                        Anulado por {d.voider?.full_name ?? 'alguien'}: {d.void_reason}
                      </p>
                    )}
                  </div>
                  {canVoid && (
                    <button type="button" onClick={() => setDialog({ kind: 'void', document: d })} className={tertiaryButtonClass}>
                      Anular
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <Modal title="Subir documento" open={dialog?.kind === 'upload'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'upload' && <UploadForm patientId={patientId} onDone={done} />}
      </Modal>
      <Modal title="Anular documento" open={dialog?.kind === 'void'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'void' && <VoidForm document={dialog.document} onDone={done} />}
      </Modal>
    </Panel>
  )
}

function UploadForm({ patientId, onDone }: { patientId: string; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const readsRecord = current.roles.some((role) => clinicalReaderRoles.includes(role.code))
  const types = useQuery({ queryKey: ['document-types', current.id], queryFn: () => listDocumentTypes(current.id) })
  // Quien no lee la HC solo puede subir administrativos (la base lo vuelve a controlar).
  const offered = (types.data ?? []).filter((t) => readsRecord || !t.is_clinical_record)
  const [file, setFile] = useState<File | null>(null)
  const [typeId, setTypeId] = useState('')
  const [date, setDate] = useState(todayInMendoza())
  const [title, setTitle] = useState('')
  const [tried, setTried] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLInputElement>(null)

  const fileError = fileProblem(file)
  const dateError = documentDateProblem(date, todayInMendoza())
  const typeError = typeId === '' ? 'Elegí el tipo de documento.' : null

  const mutation = useMutation({
    mutationFn: () => uploadDocument(current.id, { patientId, file: file as File, documentTypeId: typeId, documentDate: date, title }),
    onSuccess: () => onDone('Subimos el documento.'),
  })

  if (types.isPending) return <p role="status" className="text-ink-3">Cargando…</p>
  if (types.isError) return <Notice tone="danger">{types.error.message}</Notice>
  if (offered.length === 0) {
    return <Notice tone="warn">Tu rol solo sube documentos administrativos, y la institución todavía no tiene ningún tipo administrativo. Pedíselo a Dirección.</Notice>
  }

  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        setTried(true)
        if (fileError === null && dateError === null && typeError === null) mutation.mutate()
      }}
    >
      <div className="flex flex-col gap-1.5">
        <span className="text-[0.84rem] font-semibold">Archivo</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => camera.current?.click()} className={secondaryButtonClass}>
            Sacar foto
          </button>
          <button type="button" onClick={() => picker.current?.click()} className={secondaryButtonClass}>
            Elegir archivo
          </button>
        </div>
        <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <input ref={picker} type="file" accept={acceptAttribute} className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <p className="text-[0.84rem] text-ink-2">{file === null ? 'PDF o imagen, hasta 10 MB.' : `${file.name} · ${formatBytes(file.size)}`}</p>
        {tried && fileError !== null && <p className="text-[0.84rem] text-danger">{fileError}</p>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="documentType" className="text-[0.84rem] font-semibold">
          Tipo de documento
        </label>
        <select id="documentType" value={typeId} onChange={(e) => setTypeId(e.target.value)} className={selectClass}>
          <option value="">Elegí un tipo</option>
          {offered.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
              {t.is_clinical_record ? ' (historia clínica)' : ''}
            </option>
          ))}
        </select>
        {tried && typeError !== null && <p className="text-[0.84rem] text-danger">{typeError}</p>}
      </div>

      <FormField
        id="documentDate"
        label="Fecha del documento (la que figura en el papel)"
        error={tried && dateError !== null ? dateError : undefined}
        inputProps={{ type: 'date', value: date, max: todayInMendoza(), onChange: (e) => setDate(e.target.value) }}
      />
      <FormField
        id="documentTitle"
        label="Descripción (opcional)"
        inputProps={{ autoComplete: 'off', value: title, placeholder: 'Si la dejás vacía, se usa el tipo', onChange: (e) => setTitle(e.target.value) }}
      />

      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Subiendo…' : 'Subir documento'}
      </button>
    </form>
  )
}

function VoidForm({ document, onDone }: { document: PatientDocument; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () => voidDocument(current.id, document.id, reason),
    onSuccess: () => onDone(`Anulamos ${document.title}.`),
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
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{document.title}</strong> queda tachado en la lista, con tu nombre y el motivo. No sale más en el PDF de la historia
        clínica. El archivo se conserva.
      </p>
      <FormField
        id="voidReason"
        label="Motivo"
        inputProps={{ autoComplete: 'off', value: reason, placeholder: 'Por ejemplo: era de otro paciente', onChange: (e) => setReason(e.target.value) }}
      />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || reason.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Anulando…' : 'Anular documento'}
      </button>
    </form>
  )
}
