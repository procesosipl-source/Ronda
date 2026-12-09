import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { discardAddendumDraft, discardDraft, saveAddendumDraft, saveDraft, signAddendum, signNote } from './clinicalNotesApi'
import { addendumSchema, noteSchema, type NoteValues } from './clinicalNoteRules'

const texts = {
  note: {
    label: 'Evolución',
    placeholder: 'Qué se trabajó, cómo se presentó el paciente, acuerdos y próximos pasos.',
    hint: 'Al firmar, la evolución queda cerrada. Cualquier corrección posterior se agrega como adenda.',
    saved: 'Guardamos el borrador. Solo lo ves vos hasta que lo firmes.',
    signed: 'Listo, firmaste la evolución.',
    confirm: '¿Firmás la evolución? Después no se puede modificar ni borrar.',
    sign: 'Firmar evolución',
  },
  addendum: {
    label: 'Adenda',
    placeholder: 'Qué corregís o qué agregás a la evolución.',
    hint: 'La evolución original no cambia: la adenda queda debajo, a la vista, con tu firma.',
    saved: 'Guardamos el borrador de la adenda. Solo lo ves vos hasta que la firmes.',
    signed: 'Listo, firmaste la adenda.',
    confirm: '¿Firmás la adenda? Después no se puede modificar ni borrar.',
    sign: 'Firmar adenda',
  },
}

/**
 * Escribir una evolución o una adenda (flujo 08). Va dentro de un Modal.
 * Guardar borrador: solo lo ve su autor. Firmar: queda cerrada y no se modifica más (regla 5).
 */
export function NoteEditor(props: {
  patientId: string
  /** "Terapia individual del lunes 7 de diciembre, 09:00" o "Registro sin turno · hoy". */
  context: string
  appointmentId?: string | null
  /** El borrador que ya existe: de evolución, o de adenda si viene `addendumTo`. */
  noteId?: string | null
  initialBody?: string
  /** Si viene, se escribe una adenda a esta evolución firmada. */
  addendumTo?: string
  /** Texto de la evolución original, para tenerla a la vista al escribir la adenda. */
  quote?: string
  onDone: (message: string) => void
}) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const addendumTo = props.addendumTo
  const t = addendumTo === undefined ? texts.note : texts.addendum
  const [confirming, setConfirming] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const { register, handleSubmit, getValues, formState } = useForm<NoteValues>({
    resolver: schemaResolver(addendumTo === undefined ? noteSchema : addendumSchema),
    defaultValues: { body: props.initialBody ?? '' },
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['clinical-notes', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['clinical-note-addenda', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['pending-notes', current.id] })
  }
  // El borrador que ya existe, o el que se guarda al firmar (si la firma falla, el reintento sigue sobre ese).
  const [draftId, setDraftId] = useState<string | null>(props.noteId ?? null)

  const saveText = (body: string, id: string | null) =>
    addendumTo === undefined
      ? saveDraft(current.id, { patientId: props.patientId, appointmentId: props.appointmentId ?? null, noteId: id, body })
      : saveAddendumDraft(current.id, { noteId: addendumTo, addendumId: id, body })

  const save = useMutation({
    mutationFn: (v: NoteValues) => saveText(v.body, draftId),
    onSuccess: () => {
      refresh()
      props.onDone(t.saved)
    },
  })
  const sign = useMutation({
    mutationFn: async (v: NoteValues) => {
      let id = draftId
      if (id === null) {
        id = await saveText(v.body, null)
        setDraftId(id)
      }
      if (addendumTo === undefined) await signNote(current.id, { noteId: id, body: v.body })
      else await signAddendum(current.id, { addendumId: id, body: v.body })
    },
    onSuccess: () => {
      refresh()
      props.onDone(t.signed)
    },
    onError: () => {
      // Si la firma falló después de guardar, el texto ya quedó como borrador.
      refresh()
      setConfirming(false)
    },
  })
  const discard = useMutation({
    mutationFn: () => (addendumTo === undefined ? discardDraft(current.id, draftId as string) : discardAddendumDraft(current.id, draftId as string)),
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
      {props.quote !== undefined && (
        <blockquote className="max-h-40 overflow-y-auto border-l-[3px] border-line pl-3 text-[0.88rem] whitespace-pre-wrap text-ink-2">{props.quote}</blockquote>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="noteBody" className="text-[0.84rem] font-semibold">
          {t.label}
        </label>
        <textarea
          id="noteBody"
          rows={addendumTo === undefined ? 10 : 6}
          {...register('body', { onChange: () => setConfirming(false) })}
          aria-invalid={errors.body !== undefined}
          placeholder={t.placeholder}
          className={`${addendumTo === undefined ? 'min-h-[200px]' : 'min-h-[140px]'} rounded-control border border-line bg-surface px-3 py-2 text-ink`}
        />
        {errors.body && <p className="text-[0.84rem] text-danger">{errors.body.message}</p>}
      </div>
      <p className="text-[0.8rem] text-ink-3">{t.hint}</p>
      {error !== null && <Notice tone="danger">{error.message}</Notice>}

      {confirming ? (
        <div className="flex flex-col gap-3 rounded-control bg-primary-soft px-3 py-3" role="alert">
          <p className="text-[0.9rem] font-semibold text-ink">{t.confirm}</p>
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
          <p className="text-[0.9rem] font-semibold text-ink">
            {addendumTo === undefined ? '¿Descartás el borrador? No cuenta como evolución y deja de verse.' : '¿Descartás el borrador de la adenda? Deja de verse.'}
          </p>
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
          {draftId !== null && (
            <button type="button" onClick={() => setConfirmDiscard(true)} className={`${tertiaryButtonClass} mr-auto`}>
              Descartar borrador
            </button>
          )}
          <button type="submit" disabled={busy} className={secondaryButtonClass}>
            {save.isPending ? 'Guardando…' : 'Guardar borrador'}
          </button>
          <button type="button" disabled={busy} onClick={handleSubmit(() => setConfirming(true))} className={`${primaryButtonClass} px-4`}>
            {t.sign}
          </button>
        </div>
      )}
    </form>
  )
}
