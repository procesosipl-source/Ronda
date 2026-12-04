import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { schemaResolver } from '../../lib/formValidation'
import { useInstitution } from '../institutions/institutionContext'
import { todayInMendoza } from '../patients/patientRules'
import { addDays, blockDescription, formatLongDay } from './agendaRules'
import { holidaySchema, type HolidayValues } from './appointmentForms'
import { AffectedList, BlockForm } from './AppointmentActions'
import { addHoliday, listBlocks, listHolidays, removeBlock, removeHoliday, type AffectedAppointment, type AgendaBlock, type Holiday } from './blocksApi'

/** Hasta cuándo se listan feriados y cierres: un año desde hoy. */
const horizonDays = 365

type HolidayDialog = { kind: 'add' } | { kind: 'added'; affected: AffectedAppointment[] } | { kind: 'remove'; holiday: Holiday } | null

/**
 * Feriados de la institución (flujo 07). Los nacionales vienen cargados por IPL; cada institución
 * suma los suyos (un aniversario, un asueto provincial) o quita los que trabaja.
 */
export function HolidaysPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const today = todayInMendoza()
  const [dialog, setDialog] = useState<HolidayDialog>(null)
  const holidays = useQuery({
    queryKey: ['holidays', current.id, today, addDays(today, horizonDays)],
    queryFn: () => listHolidays(current.id, today, addDays(today, horizonDays)),
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['holidays', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['availability', current.id] })
  }

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Feriados</h2>
        <button type="button" onClick={() => setDialog({ kind: 'add' })} className={secondaryButtonClass}>
          Agregar
        </button>
      </header>
      <div className="px-4 py-3 sm:px-5">
        <p className="text-[0.88rem] text-ink-2">
          Los feriados nacionales vienen cargados. Agregá los propios de la clínica y quitá los días que sí se atiende. En un feriado no se dan turnos.
        </p>
        {holidays.isError ? (
          <div className="mt-3">
            <Notice tone="danger">{holidays.error.message}</Notice>
          </div>
        ) : holidays.isPending ? (
          <p role="status" className="mt-3 text-ink-3">
            Cargando…
          </p>
        ) : holidays.data.length === 0 ? (
          <p className="mt-3 text-ink-2">No hay feriados cargados para el próximo año.</p>
        ) : (
          <ul className="mt-2">
            {holidays.data.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
                <span className="min-w-[200px] flex-1">
                  <span className="font-semibold">{formatLongDay(h.holiday_date)}</span> · {h.name}
                  <span className="block text-[0.8rem] text-ink-3">
                    {h.origin === 'national' ? 'Nacional' : 'De la clínica'}
                    {h.note !== null && ` · ${h.note}`}
                  </span>
                </span>
                <button type="button" onClick={() => setDialog({ kind: 'remove', holiday: h })} className={tertiaryButtonClass}>
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal title={dialog?.kind === 'remove' ? 'Quitar feriado' : 'Agregar feriado'} open={dialog !== null} onClose={() => setDialog(null)}>
        {dialog?.kind === 'add' && (
          <HolidayForm
            onDone={(affected) => {
              refresh()
              if (affected.length === 0) {
                setDialog(null)
                onDone('Listo, agregamos el feriado.')
              } else {
                setDialog({ kind: 'added', affected })
              }
            }}
          />
        )}
        {dialog?.kind === 'added' && (
          <div className="flex flex-col gap-4">
            <Notice tone="ok">Listo, agregamos el feriado.</Notice>
            <AffectedList affected={dialog.affected} where="ese día" />
            <button type="button" onClick={() => setDialog(null)} className={primaryButtonClass}>
              Entendido
            </button>
          </div>
        )}
        {dialog?.kind === 'remove' && (
          <RemoveHoliday
            holiday={dialog.holiday}
            onDone={() => {
              setDialog(null)
              refresh()
              onDone('Listo, quitamos el feriado. Ese día vuelve a tener horarios.')
            }}
          />
        )}
      </Modal>
    </section>
  )
}

function HolidayForm({ onDone }: { onDone: (affected: AffectedAppointment[]) => void }) {
  const { current } = useInstitution()
  const today = todayInMendoza()
  const { register, handleSubmit, formState } = useForm<HolidayValues>({
    resolver: schemaResolver(holidaySchema(today)),
    defaultValues: { date: '', name: '' },
  })
  const mutation = useMutation({ mutationFn: (v: HolidayValues) => addHoliday(current.id, v.date, v.name), onSuccess: onDone })
  const { errors } = formState
  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
      <FormField id="holidayDate" label="Día" error={errors.date?.message} inputProps={{ type: 'date', min: today, ...register('date') }} />
      <FormField id="holidayName" label="Nombre" error={errors.name?.message} inputProps={{ placeholder: 'Ej.: Aniversario de la clínica', ...register('name') }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Agregar feriado'}
      </button>
    </form>
  )
}

function RemoveHoliday({ holiday, onDone }: { holiday: Holiday; onDone: () => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => removeHoliday(current.id, holiday.id), onSuccess: onDone })
  return (
    <div className="flex flex-col gap-4">
      <p>
        ¿Quitar <strong className="font-semibold">{holiday.name}</strong> ({formatLongDay(holiday.holiday_date)})? Ese día se van a poder dar turnos.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Quitando…' : 'Quitar feriado'}
      </button>
    </div>
  )
}

type BlockDialog = { kind: 'add' } | { kind: 'added'; affected: AffectedAppointment[] } | { kind: 'remove'; block: AgendaBlock } | null

/** Cierres de sede: un corte de luz, una mudanza. Mientras dura, nadie da turnos en esa sede. */
export function SiteBlocksPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const today = todayInMendoza()
  const [dialog, setDialog] = useState<BlockDialog>(null)
  const blocks = useQuery({
    queryKey: ['blocks', current.id, 'sites', today],
    queryFn: () => listBlocks(current.id, { sitesOnly: true }, today, addDays(today, horizonDays)),
  })
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['blocks', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['availability', current.id] })
  }

  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-5">
        <h2 className="text-[1.1rem] font-semibold">Cierres de sede</h2>
        <button type="button" onClick={() => setDialog({ kind: 'add' })} className={secondaryButtonClass}>
          Cerrar una sede
        </button>
      </header>
      <div className="px-4 py-3 sm:px-5">
        <p className="text-[0.88rem] text-ink-2">Mientras una sede está cerrada, nadie da turnos en ella. Los bloqueos de cada profesional se cargan desde la Agenda.</p>
        {blocks.isError ? (
          <div className="mt-3">
            <Notice tone="danger">{blocks.error.message}</Notice>
          </div>
        ) : blocks.isPending ? (
          <p role="status" className="mt-3 text-ink-3">
            Cargando…
          </p>
        ) : blocks.data.length === 0 ? (
          <p className="mt-3 text-ink-2">No hay cierres por delante.</p>
        ) : (
          <ul className="mt-2">
            {blocks.data.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
                <span className="min-w-[200px] flex-1">
                  <span className="font-semibold">{b.site?.name}</span>
                  <span className="block text-[0.84rem] text-ink-2">{blockDescription(b)}</span>
                </span>
                <button type="button" onClick={() => setDialog({ kind: 'remove', block: b })} className={tertiaryButtonClass}>
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal title={dialog?.kind === 'remove' ? 'Quitar cierre' : 'Cerrar una sede'} open={dialog !== null} onClose={() => setDialog(null)}>
        {dialog?.kind === 'add' && (
          <BlockForm
            who=""
            onDone={(affected) => {
              refresh()
              if (affected.length === 0) {
                setDialog(null)
                onDone('Listo, la sede queda cerrada en ese rango.')
              } else {
                setDialog({ kind: 'added', affected })
              }
            }}
          />
        )}
        {dialog?.kind === 'added' && (
          <div className="flex flex-col gap-4">
            <Notice tone="ok">Listo, la sede queda cerrada en ese rango.</Notice>
            <AffectedList affected={dialog.affected} where="en la sede cerrada" />
            <button type="button" onClick={() => setDialog(null)} className={primaryButtonClass}>
              Entendido
            </button>
          </div>
        )}
        {dialog?.kind === 'remove' && (
          <RemoveSiteBlock
            block={dialog.block}
            onDone={() => {
              setDialog(null)
              refresh()
              onDone('Listo, quitamos el cierre.')
            }}
          />
        )}
      </Modal>
    </section>
  )
}

function RemoveSiteBlock({ block, onDone }: { block: AgendaBlock; onDone: () => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => removeBlock(current.id, block.id), onSuccess: onDone })
  return (
    <div className="flex flex-col gap-4">
      <p>
        ¿Quitar el cierre de <strong className="font-semibold">{block.site?.name}</strong>? {blockDescription(block)}.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Quitando…' : 'Quitar cierre'}
      </button>
    </div>
  )
}
