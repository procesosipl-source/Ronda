import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { discardDraft, saveDraft, signNote } from './clinicalNotesApi'
import { noteSchema, type NoteValues } from './clinicalNoteRules'

/**
 * Escribir una evolución (flujo 08). Va dentro de un Modal.
 * Guardar borrador: solo lo ve su autor. Firmar: queda cerrada y no se modifica más (regla 5).
 */
export function NoteEditor(props: {
  patientId: string
  /** "Terapia individual del lunes 7 de diciembre, 09:00" o "Registro sin turno · hoy". */
  context: string
  appointmentId?: string | null
  noteId?: string | null
  initialBody?: string
  onDone: (message: string) => void
}) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const { register, handleSubmit, getValues, formState } = useForm<NoteValues>({
    resolver: schemaResolver(noteSchema),
    defaultValues: { body: props.initialBody ?? '' },
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['clinical-notes', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['pending-notes', current.id] })
  }
  // El borrador que ya existe, o el que se guarda al firmar (si la firma falla, el reintento sigue sobre ese).
  const [noteId, setNoteId] = useState<string | null>(props.noteId ?? null)
  const target = { patientId: props.patientId, appointmentId: props.appointmentId ?? null }
  const save = useMutation({
    mutationFn: (v: NoteValues) => saveDraft(current.id, { ...target, noteId, body: v.body }),
    onSuccess: () => {
      refresh()
      props.onDone('Guardamos el borrador. Solo lo ves vos hasta que lo firmes.')
    },
  })
  const sign = useMutation({
    mutationFn: async (v: NoteValues) => {
      let id = noteId
      if (id === null) {
        id = await saveDraft(current.id, { ...target, body: v.body })
        setNoteId(id)
      }
      await signNote(current.id, { noteId: id, body: v.body })
    },
    onSuccess: () => {
      refresh()
      props.onDone('Listo, firmaste la evolución.')
    },
    onError: () => {
      // Si la firma falló después de guardar, el texto ya quedó como borrador.
      refresh()
      setConfirming(false)
    },
  })
  const discard = useMutation({
    mutationFn: () => discardDraft(current.id, noteId as string),
    onSuccess: () => {
      refresh()
      props.onDone('Descartamos el borrador.')
    },
  })
  const busy = save.isPending || sign.isPending || discard.isPending
  const error = save.error ?? sign.error ?? discard.error
  const { errors } = formState

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => save.mutate(v))} noValidate>
      <p className="text-[0.88rem] text-ink-2">{props.context}</p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="noteBody" className="text-[0.84rem] font-semibold">
          Evolución
        </label>
        <textarea
          id="noteBody"
          rows={10}
          {...register('body', { onChange: () => setConfirming(false) })}
          aria-invalid={errors.body !== undefined}
          placeholder="Qué se trabajó, cómo se presentó el paciente, acuerdos y próximos pasos."
          className="min-h-[200px] rounded-control border border-line bg-surface px-3 py-2 text-ink"
        />
        {errors.body && <p className="text-[0.84rem] text-danger">{errors.body.message}</p>}
      </div>
      <p className="text-[0.8rem] text-ink-3">Al firmar, la evolución queda cerrada. Cualquier corrección posterior se agrega como adenda.</p>
      {error !== null && <Notice tone="danger">{error.message}</Notice>}

      {confirming ? (
        <div className="flex flex-col gap-3 rounded-control bg-primary-soft px-3 py-3" role="alert">
          <p className="text-[0.9rem] font-semibold text-ink">¿Firmás la evolución? Después no se puede modificar ni borrar.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setConfirming(false)} className={tertiaryButtonClass}>
              Volver
            </button>
            <button type="button" disabled={busy} onClick={() => sign.mutate({ body: getValues('body') })} className={`${primaryButtonClass} px-4`}>
              {sign.isPending ? 'Firmando…' : 'Sí, firmar'}
            </button>
          </div>
        </div>
      ) : confirmDiscard ? (
        <div className="flex flex-col gap-3 rounded-control bg-sunk px-3 py-3" role="alert">
          <p className="text-[0.9rem] font-semibold text-ink">¿Descartás el borrador? No cuenta como evolución y deja de verse.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setConfirmDiscard(false)} className={tertiaryButtonClass}>
              Volver
            </button>
            <button type="button" disabled={busy} onClick={() => discard.mutate()} className={secondaryButtonClass}>
              {discard.isPending ? 'Descartando…' : 'Sí, descartar'}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {noteId !== null && (
            <button type="button" onClick={() => setConfirmDiscard(true)} className={`${tertiaryButtonClass} mr-auto`}>
              Descartar borrador
            </button>
          )}
          <button type="submit" disabled={busy} className={secondaryButtonClass}>
            {save.isPending ? 'Guardando…' : 'Guardar borrador'}
          </button>
          <button type="button" disabled={busy} onClick={handleSubmit(() => setConfirming(true))} className={`${primaryButtonClass} px-4`}>
            Firmar evolución
          </button>
        </div>
      )}
    </form>
  )
}
