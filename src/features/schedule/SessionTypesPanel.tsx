import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { FormField } from '../../components/FormField'
import { secondaryButtonClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { deactivateSessionType, listSessionTypes, saveSessionType, type SessionType } from './appointmentsApi'

type Dialog = { kind: 'edit'; type?: SessionType } | { kind: 'deactivate'; type: SessionType } | null

/** Tipos de sesión de la institución. Los editan Dirección, Coordinación y Administración (ADR 0009). */
export function SessionTypesPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const types = useQuery({ queryKey: ['session-types', current.id], queryFn: () => listSessionTypes(current.id) })

  const done = (message: string) => {
    setDialog(null)
    onDone(message)
    void queryClient.invalidateQueries({ queryKey: ['session-types', current.id] })
  }

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Tipos de sesión</h2>
        <button type="button" onClick={() => setDialog({ kind: 'edit' })} className={secondaryButtonClass}>
          Agregar
        </button>
      </header>
      <div className="px-4 py-3 sm:px-5">
        <p className="text-[0.88rem] text-ink-2">Se eligen al dar un turno. Darlos de baja no cambia los turnos que ya los usan.</p>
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
                <span>{t.name}</span>
                <span className="flex gap-1">
                  <button type="button" onClick={() => setDialog({ kind: 'edit', type: t })} className={tertiaryButtonClass}>
                    Renombrar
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

      <Modal title={dialog?.kind === 'edit' && dialog.type ? 'Renombrar tipo de sesión' : 'Agregar tipo de sesión'} open={dialog?.kind === 'edit'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'edit' && <TypeForm type={dialog.type} onDone={done} />}
      </Modal>
      <Modal title="Dar de baja" open={dialog?.kind === 'deactivate'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'deactivate' && <DeactivateForm type={dialog.type} onDone={done} />}
      </Modal>
    </section>
  )
}

function TypeForm({ type, onDone }: { type?: SessionType | undefined; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [name, setName] = useState(type?.name ?? '')
  const mutation = useMutation({
    mutationFn: () => saveSessionType(current.id, name, type?.id),
    onSuccess: () => onDone(type === undefined ? `Agregamos ${name.trim()}.` : `Ahora se llama ${name.trim()}.`),
  })
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        mutation.mutate()
      }}
      noValidate
    >
      <FormField id="sessionTypeName" label="Nombre" inputProps={{ autoComplete: 'off', value: name, onChange: (e) => setName(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || name.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}

function DeactivateForm({ type, onDone }: { type: SessionType; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({
    mutationFn: () => deactivateSessionType(current.id, type.id),
    onSuccess: () => onDone(`Dimos de baja ${type.name}.`),
  })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{type.name}</strong> deja de aparecer al dar turnos nuevos. Los turnos que ya lo tienen no cambian.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Dando de baja…' : 'Dar de baja'}
      </button>
    </div>
  )
}
