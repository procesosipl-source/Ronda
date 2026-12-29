import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate } from '../patients/patientRules'
import { mendozaDateTime } from '../schedule/agendaRules'
import {
  changeMedicationOrder,
  listMedications,
  listPrescribers,
  listRoutes,
  patientMedication,
  prescribeMedication,
  suspendMedicationOrder,
  type OrderValues,
} from './medicationApi'
import { endReasonLabels, medicationLabel, parseTimes, scheduleLabel, splitOrders, type MedicationOrder } from './medicationRules'
import { RecentAdministrations } from './RecentAdministrations'

type Dialog = { kind: 'prescribe' } | { kind: 'change'; order: MedicationOrder } | { kind: 'suspend'; order: MedicationOrder } | null

function when(iso: string): string {
  const d = mendozaDateTime(iso)
  return `${formatDate(d.date)} ${d.time}`
}

/** Medicación en la ficha (flujo 14, ADR 0026): esquemas vigentes con su versión y horarios; los cerrados, atenuados. */
export function PatientMedicationPanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const enabled = current.modules.includes('medication')
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [showPast, setShowPast] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const query = useQuery({ queryKey: ['patient-medication', current.id, patientId], enabled, queryFn: () => patientMedication(current.id, patientId) })
  if (!enabled || query.data === undefined || query.data === null) {
    return query.isError ? <Notice tone="danger">{query.error.message}</Notice> : null
  }
  const { canPrescribe, orders } = query.data
  const { current: active, past } = splitOrders(orders)
  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['patient-medication', current.id, patientId] })
    void queryClient.invalidateQueries({ queryKey: ['inpatient-orders', current.id] })
  }

  return (
    <Panel
      title="Medicación"
      action={
        canPrescribe ? (
          <button type="button" onClick={() => setDialog({ kind: 'prescribe' })} className={tertiaryButtonClass}>
            Indicar
          </button>
        ) : undefined
      }
    >
      {notice !== null && <Notice tone="ok">{notice}</Notice>}
      {active.length === 0 ? (
        <p className="text-ink-2">No tiene medicación indicada.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {active.map((o) => (
            <li key={o.id} className="flex flex-col gap-1 py-2.5">
              <p>
                <strong className="font-semibold">{medicationLabel(o)}</strong> · {o.dose} · {o.routeCode}
                <span className="ml-2 rounded-full bg-sunk px-2 py-0.5 text-[0.78rem] text-ink-2">v{o.version}</span>
              </p>
              <p className={o.isPrn ? 'text-[0.9rem] font-semibold text-ink-2' : 'text-[0.9rem]'}>{scheduleLabel(o)}</p>
              {o.instructions !== null && <p className="text-[0.88rem] text-ink-2">{o.instructions}</p>}
              <p className="text-[0.82rem] text-ink-3">
                Indicó {o.prescriberName ?? 'sin dato'} · desde {when(o.validFrom)}
              </p>
              {canPrescribe && (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setDialog({ kind: 'change', order: o })} className={secondaryButtonClass}>
                    Cambiar
                  </button>
                  <button type="button" onClick={() => setDialog({ kind: 'suspend', order: o })} className={secondaryButtonClass}>
                    Suspender
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <RecentAdministrations patientId={patientId} />
      {past.length > 0 && (
        <div className="mt-3">
          <button type="button" onClick={() => setShowPast(!showPast)} className={tertiaryButtonClass}>
            {showPast ? 'Ocultar las anteriores' : `Ver las anteriores (${past.length})`}
          </button>
          {showPast && (
            <ul className="mt-2 flex flex-col gap-2 text-ink-3">
              {past.map((o) => (
                <li key={o.id} className="text-[0.88rem]">
                  {medicationLabel(o)} · {o.dose} · {o.routeCode} · {scheduleLabel(o)} · v{o.version}
                  <br />
                  {when(o.validFrom)} a {when(o.validTo ?? o.validFrom)} · {endReasonLabels[o.endReason ?? ''] ?? ''}
                  {o.endReason === 'suspended' && o.endNote !== null && `: ${o.endNote}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <Modal
        title={dialog?.kind === 'change' ? `Cambiar · ${medicationLabel(dialog.order)}` : dialog?.kind === 'suspend' ? `Suspender · ${medicationLabel(dialog.order)}` : 'Indicar medicación'}
        open={dialog !== null}
        onClose={() => setDialog(null)}
      >
        {dialog?.kind === 'prescribe' && <OrderForm patientId={patientId} onDone={done} />}
        {dialog?.kind === 'change' && <OrderForm patientId={patientId} order={dialog.order} onDone={done} />}
        {dialog?.kind === 'suspend' && <SuspendForm order={dialog.order} onDone={done} />}
      </Modal>
    </Panel>
  )
}

function OrderForm({ patientId, order, onDone }: { patientId: string; order?: MedicationOrder; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const isDirector = current.roles.some((r) => r.code === 'director')
  const medications = useQuery({ queryKey: ['medications', current.id], queryFn: () => listMedications(current.id) })
  const routes = useQuery({ queryKey: ['medication-routes', current.id], queryFn: () => listRoutes(current.id) })
  const prescribers = useQuery({ queryKey: ['prescribers', current.id], enabled: isDirector, queryFn: () => listPrescribers(current.id) })
  const [medicationId, setMedicationId] = useState(order?.medicationId ?? '')
  const [dose, setDose] = useState(order?.dose ?? '')
  const [routeId, setRouteId] = useState(order?.routeId ?? '')
  const [isPrn, setIsPrn] = useState(order?.isPrn ?? false)
  const [timesText, setTimesText] = useState(order?.times.join(', ') ?? '')
  const [prnIndication, setPrnIndication] = useState(order?.prnIndication ?? '')
  const [instructions, setInstructions] = useState(order?.instructions ?? '')
  const [prescriberId, setPrescriberId] = useState('')
  const parsed = parseTimes(timesText)
  const timesError = !isPrn && 'error' in parsed ? parsed.error : undefined
  const times = isPrn || 'error' in parsed ? [] : parsed.times
  const route = routeId === '' ? routes.data?.[0]?.id ?? '' : routeId
  const invalid =
    medicationId === '' || dose.trim() === '' || route === '' || timesError !== undefined || (isPrn ? prnIndication.trim() === '' : times.length === 0)
  const values: OrderValues = { dose, routeId: route, times, isPrn, prnIndication, instructions, prescriberId: prescriberId === '' ? null : prescriberId }
  const mutation = useMutation({
    mutationFn: () => (order === undefined ? prescribeMedication(current.id, patientId, medicationId, values) : changeMedicationOrder(current.id, order.id, values)),
    onSuccess: () => onDone(order === undefined ? 'Indicaste la medicación.' : `Quedó la versión ${order.version + 1} del esquema.`),
  })
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (!invalid) mutation.mutate()
      }}
    >
      {order === undefined ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="orderMedication" className="text-[0.84rem] font-semibold">
            Medicamento
          </label>
          <select id="orderMedication" value={medicationId} onChange={(e) => setMedicationId(e.target.value)} className={selectClass}>
            <option value="">Elegí uno del catálogo</option>
            {(medications.data ?? []).map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.presentation !== null && ` ${m.presentation}`}
              </option>
            ))}
          </select>
          {medications.data?.length === 0 && <p className="text-[0.84rem] text-ink-3">El catálogo está vacío: cargalo desde Medicación.</p>}
        </div>
      ) : (
        <Notice tone="warn">El esquema actual se cierra ahora y queda la versión {order.version + 1}. Las tomas ya registradas no cambian.</Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="orderDose" label="Dosis" inputProps={{ value: dose, placeholder: '1 comprimido', onChange: (e) => setDose(e.target.value) }} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="orderRoute" className="text-[0.84rem] font-semibold">
            Vía
          </label>
          <select id="orderRoute" value={route} onChange={(e) => setRouteId(e.target.value)} className={selectClass}>
            {(routes.data ?? []).map((r) => (
              <option key={r.id} value={r.id}>
                {r.code} · {r.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={isPrn} onChange={(e) => setIsPrn(e.target.checked)} className="size-4 accent-primary" />A demanda (sin horario fijo)
      </label>
      {isPrn ? (
        <FormField id="orderPrn" label="Cuándo se da" inputProps={{ value: prnIndication, placeholder: 'Ante insomnio', onChange: (e) => setPrnIndication(e.target.value) }} />
      ) : (
        <FormField
          id="orderTimes"
          label="Horarios (separados por coma)"
          error={timesError}
          inputProps={{ value: timesText, placeholder: '08:00, 20:00', inputMode: 'numeric', onChange: (e) => setTimesText(e.target.value) }}
        />
      )}
      <FormField id="orderInstructions" label="Indicaciones (opcional)" inputProps={{ value: instructions, placeholder: 'Con las comidas', onChange: (e) => setInstructions(e.target.value) }} />
      {isDirector && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="orderPrescriber" className="text-[0.84rem] font-semibold">
            Indica
          </label>
          <select id="orderPrescriber" value={prescriberId} onChange={(e) => setPrescriberId(e.target.value)} className={selectClass}>
            <option value="">Yo, como profesional del equipo</option>
            {(prescribers.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.first_name} {p.last_name}
              </option>
            ))}
          </select>
        </div>
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={invalid || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : order === undefined ? 'Indicar' : 'Guardar la versión nueva'}
      </button>
    </form>
  )
}

function SuspendForm({ order, onDone }: { order: MedicationOrder; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () => suspendMedicationOrder(current.id, order.id, reason),
    onSuccess: () => onDone(`Suspendiste ${medicationLabel(order)}.`),
  })
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim() !== '') mutation.mutate()
      }}
    >
      <p>
        {order.dose} · {order.routeCode} · {scheduleLabel(order)}
      </p>
      <FormField id="suspendReason" label="Motivo" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={reason.trim() === '' || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Suspendiendo…' : 'Suspender'}
      </button>
    </form>
  )
}
