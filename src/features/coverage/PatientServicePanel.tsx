import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate, todayInMendoza } from '../patients/patientRules'
import { listServices } from '../services/servicesApi'
import { endCoverageException, patientService, setCoverageException } from './coverageApi'
import { exceptionRoles, modalityLabels, resolutionExplanation } from './coverageRules'

/** Qué prestación le corresponde hoy al paciente (flujo 17), con la excepción siempre a la vista. */
export function PatientServicePanel({ patientId }: { patientId: string }) {
  const { current } = useInstitution()
  const enabled = current.modules.includes('coverage')
  const canException = current.roles.some((r) => exceptionRoles.includes(r.code))
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<'set' | 'end' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const query = useQuery({
    queryKey: ['patient-service', current.id, patientId],
    enabled,
    queryFn: () => patientService(current.id, patientId),
  })
  if (!enabled || query.data === null) return null

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['patient-service', current.id, patientId] })
  }
  const r = query.data

  return (
    <Panel
      title="Prestación que corresponde"
      action={
        canException && r !== undefined ? (
          r.exception !== null ? (
            <button type="button" onClick={() => setDialog('end')} className={secondaryButtonClass}>
              Terminar excepción
            </button>
          ) : (
            <button type="button" onClick={() => setDialog('set')} className={secondaryButtonClass}>
              Cargar excepción
            </button>
          )
        ) : undefined
      }
    >
      {notice !== null && <Notice tone="ok">{notice}</Notice>}
      {query.isError ? (
        <Notice tone="danger">{query.error.message}</Notice>
      ) : r === undefined ? (
        <p role="status" className="text-ink-3">
          Calculando…
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {r.source === 'undefined' ? (
            <Notice tone="warn">
              <strong className="font-semibold">No definido.</strong> {resolutionExplanation(r)}
            </Notice>
          ) : (
            <p className="text-[1.05rem] font-semibold">
              {r.serviceName}
              {r.source === 'exception' && (
                <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-[0.78rem] font-semibold text-primary">Excepción</span>
              )}
            </p>
          )}
          {r.source !== 'undefined' && <p className="text-[0.88rem] text-ink-2">{resolutionExplanation(r)}</p>}
          {r.exception !== null && (
            <p className="text-[0.84rem] text-ink-2">
              Motivo: {r.exception.reason} · desde el {formatDate(r.exception.validFrom)}
              {r.exception.createdBy !== null && ` · cargó ${r.exception.createdBy}`}
            </p>
          )}
          <p className="text-[0.84rem] text-ink-3">
            Hoy: {r.payerName ?? 'sin cobertura'} · {r.statusName ?? '—'} · {modalityLabels[r.modality] ?? r.modality} · {r.weeklyFrequency} por semana
          </p>
        </div>
      )}
      <Modal title="Cargar excepción" open={dialog === 'set'} onClose={() => setDialog(null)}>
        {dialog === 'set' && <ExceptionForm patientId={patientId} onDone={done} />}
      </Modal>
      <Modal title="Terminar excepción" open={dialog === 'end'} onClose={() => setDialog(null)}>
        {dialog === 'end' && r?.exception != null && <EndException exceptionId={r.exception.id} onDone={done} />}
      </Modal>
    </Panel>
  )
}

function ExceptionForm({ patientId, onDone }: { patientId: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const services = useQuery({ queryKey: ['services', current.id], queryFn: () => listServices(current.id) })
  const [serviceId, setServiceId] = useState('')
  const [reason, setReason] = useState('')
  const [validFrom, setValidFrom] = useState(todayInMendoza())
  const mutation = useMutation({
    mutationFn: () => setCoverageException(current.id, patientId, { serviceId, reason, validFrom }),
    onSuccess: () => onDone('Cargamos la excepción. Se ve siempre con la etiqueta Excepción.'),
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
      <p className="text-[0.88rem] text-ink-2">
        Úsala cuando lo acordado con la obra social no sigue la regla. Si se repiten excepciones parecidas, falta una regla.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="exceptionService" className="text-[0.84rem] font-semibold">
          Prestación
        </label>
        <select id="exceptionService" value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={selectClass}>
          <option value="">Elegí…</option>
          {(services.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <FormField id="exceptionReason" label="Motivo" inputProps={{ value: reason, placeholder: 'Por ejemplo: acordado con la auditoría de la obra social', onChange: (e) => setReason(e.target.value) }} />
      <FormField id="exceptionFrom" label="Rige desde" inputProps={{ type: 'date', value: validFrom, onChange: (e) => setValidFrom(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || serviceId === '' || reason.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar excepción'}
      </button>
    </form>
  )
}

function EndException({ exceptionId, onDone }: { exceptionId: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () => endCoverageException(current.id, exceptionId, reason),
    onSuccess: () => onDone('Terminamos la excepción: desde hoy vuelven a valer las reglas.'),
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
      <FormField id="endExceptionReason" label="Motivo" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || reason.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Terminando…' : 'Terminar excepción'}
      </button>
    </form>
  )
}
