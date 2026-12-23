import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { deactivateDocumentType, listDocumentTypes, saveDocumentType, type DocumentType } from './documentsApi'

type Dialog = { kind: 'edit'; type?: DocumentType } | { kind: 'deactivate'; type: DocumentType } | null

/** Tipos de documento de la institución (flujo 24). Los configura solo Dirección; los cambios quedan en la auditoría. */
export function DocumentTypesPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const types = useQuery({ queryKey: ['document-types', current.id], queryFn: () => listDocumentTypes(current.id) })

  const done = (message: string) => {
    setDialog(null)
    onDone(message)
    void queryClient.invalidateQueries({ queryKey: ['document-types', current.id] })
  }

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Tipos de documento</h2>
        <button type="button" onClick={() => setDialog({ kind: 'edit' })} className={secondaryButtonClass}>
          Agregar
        </button>
      </header>
      <div className="px-4 py-3 sm:px-5">
        <p className="text-[0.88rem] text-ink-2">
          Los de la historia clínica los ven solo quienes leen la HC. Los administrativos los ven también Administración y Recepción.
        </p>
        {types.isError ? (
          <div className="mt-3">
            <Notice tone="danger">{types.error.message}</Notice>
          </div>
        ) : types.isPending ? (
          <p role="status" className="mt-3 text-ink-3">
            Cargando…
          </p>
        ) : (
          <ul className="mt-2">
            {types.data.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
                <span>
                  {t.name}
                  <span className="ml-2 rounded-full bg-sunk px-2 py-0.5 text-[0.75rem] text-ink-2">{t.is_clinical_record ? 'Historia clínica' : 'Administrativo'}</span>
                </span>
                <span className="flex gap-1">
                  <button type="button" onClick={() => setDialog({ kind: 'edit', type: t })} className={tertiaryButtonClass}>
                    Cambiar
                  </button>
                  <button type="button" onClick={() => setDialog({ kind: 'deactivate', type: t })} className={tertiaryButtonClass}>
                    Dar de baja
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal title={dialog?.kind === 'edit' && dialog.type ? 'Cambiar tipo de documento' : 'Agregar tipo de documento'} open={dialog?.kind === 'edit'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'edit' && <TypeForm type={dialog.type} onDone={done} />}
      </Modal>
      <Modal title="Dar de baja" open={dialog?.kind === 'deactivate'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'deactivate' && <DeactivateForm type={dialog.type} onDone={done} />}
      </Modal>
    </section>
  )
}

function TypeForm({ type, onDone }: { type?: DocumentType | undefined; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [name, setName] = useState(type?.name ?? '')
  const [clinical, setClinical] = useState(type?.is_clinical_record ?? true)
  const changesAccess = type !== undefined && type.is_clinical_record !== clinical
  const mutation = useMutation({
    mutationFn: () => saveDocumentType(current.id, { name, isClinicalRecord: clinical, typeId: type?.id }),
    onSuccess: () => onDone(type === undefined ? `Agregamos ${name.trim()}.` : `Guardamos ${name.trim()}.`),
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
      <FormField id="documentTypeName" label="Nombre" inputProps={{ autoComplete: 'off', value: name, onChange: (e) => setName(e.target.value) }} />
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={clinical} onChange={(e) => setClinical(e.target.checked)} className="mt-1 size-4 accent-primary" />
        <span>
          <span className="font-semibold">Forma parte de la historia clínica</span>
          <span className="block text-[0.84rem] text-ink-2">Solo lo ven quienes leen la HC, y cada vez que alguien lo abre queda en la auditoría.</span>
        </span>
      </label>
      {changesAccess && (
        <Notice tone="warn">Este cambio vale también para todos los documentos de este tipo que ya están cargados: cambia quién los puede ver.</Notice>
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || name.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}

function DeactivateForm({ type, onDone }: { type: DocumentType; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({
    mutationFn: () => deactivateDocumentType(current.id, type.id),
    onSuccess: () => onDone(`Dimos de baja ${type.name}.`),
  })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{type.name}</strong> deja de aparecer al subir documentos nuevos. Los documentos que ya lo tienen no cambian.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Dando de baja…' : 'Dar de baja'}
      </button>
    </div>
  )
}
