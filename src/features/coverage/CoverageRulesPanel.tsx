import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { listPayers } from '../payers/payers'
import { listServices } from '../services/servicesApi'
import {
  deleteCoverageRule,
  listCoverageRules,
  listPatientStatuses,
  moveCoverageRule,
  saveCoverageRule,
  setStatusBilling,
  type CoverageRule,
  type PatientStatusRow,
} from './coverageApi'
import { modalities, modalityLabels, payerOperatorLabels, payerOperators, ruleConditions, ruleEditorRoles, ruleResult } from './coverageRules'

type Dialog = { kind: 'rule'; rule?: CoverageRule } | { kind: 'delete'; rule: CoverageRule } | { kind: 'status'; status: PatientStatusRow } | null

/** Reglas de cobertura (flujo 17): gana la primera que coincide. Las edita Dirección; las ve Administración. */
export function CoverageRulesPanel() {
  const { current } = useInstitution()
  const canEdit = current.roles.some((r) => ruleEditorRoles.includes(r.code))
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const rules = useQuery({ queryKey: ['coverage-rules', current.id], queryFn: () => listCoverageRules(current.id) })
  const statuses = useQuery({ queryKey: ['patient-statuses-billing', current.id], queryFn: () => listPatientStatuses(current.id) })
  const services = useQuery({ queryKey: ['services', current.id], queryFn: () => listServices(current.id) })

  const refresh = (message: string | null) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['coverage-rules', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['patient-statuses-billing', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['patient-service'] })
  }
  const move = useMutation({
    mutationFn: (v: { id: string; direction: -1 | 1 }) => moveCoverageRule(current.id, v.id, v.direction),
    onSuccess: () => refresh(null),
  })
  const serviceName = (id: string | null) => services.data?.find((s) => s.id === id)?.name ?? null

  return (
    <>
      <Panel
        title="Reglas de cobertura"
        action={
          canEdit ? (
            <button type="button" onClick={() => setDialog({ kind: 'rule' })} className={secondaryButtonClass}>
              Agregar regla
            </button>
          ) : undefined
        }
      >
        <p className="mb-3 text-[0.88rem] text-ink-2">
          Qué prestación se presenta por cada paciente. Se miran en orden y gana la primera que coincide. Si ninguna coincide, queda{' '}
          <strong className="font-semibold">No definido</strong> y el cierre del mes se bloquea hasta resolverlo.
        </p>
        {notice !== null && <Notice tone="ok">{notice}</Notice>}
        {move.isError && <Notice tone="danger">{move.error.message}</Notice>}
        {rules.isError ? (
          <Notice tone="danger">{rules.error.message}</Notice>
        ) : rules.isPending ? (
          <p role="status" className="text-ink-3">
            Cargando…
          </p>
        ) : rules.data.length === 0 ? (
          <Notice tone="warn">Todavía no hay reglas: todos los pacientes dan No definido.</Notice>
        ) : (
          <ol aria-label="Reglas en orden">
            {rules.data.map((rule, index) => (
              <li key={rule.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2.5 last:border-b-0">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sunk text-[0.84rem] font-semibold">
                    {rule.position}
                  </span>
                  <div>
                    <p className="text-[0.88rem] text-ink-2">Si: {ruleConditions(rule)}</p>
                    <p className="font-semibold">→ {ruleResult(rule)}</p>
                  </div>
                </div>
                {canEdit && (
                  <span className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      aria-label={`Subir la regla ${rule.position}`}
                      disabled={index === 0 || move.isPending}
                      onClick={() => move.mutate({ id: rule.id, direction: -1 })}
                      className={`${tertiaryButtonClass} disabled:opacity-40`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Bajar la regla ${rule.position}`}
                      disabled={index === rules.data.length - 1 || move.isPending}
                      onClick={() => move.mutate({ id: rule.id, direction: 1 })}
                      className={`${tertiaryButtonClass} disabled:opacity-40`}
                    >
                      ↓
                    </button>
                    <button type="button" onClick={() => setDialog({ kind: 'rule', rule })} className={tertiaryButtonClass}>
                      Editar
                    </button>
                    <button type="button" onClick={() => setDialog({ kind: 'delete', rule })} className={tertiaryButtonClass}>
                      Quitar
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Panel title="Estados del paciente y facturación">
        <p className="mb-3 text-[0.88rem] text-ink-2">
          Qué estados se facturan (y piden autorización), y qué prestación da cada uno cuando una regla dice "la prestación del estado".
        </p>
        {statuses.isError ? (
          <Notice tone="danger">{statuses.error.message}</Notice>
        ) : (
          <ul>
            {(statuses.data ?? []).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line py-2 last:border-b-0">
                <span>
                  <strong className="font-semibold">{s.name}</strong>
                  <span className="ml-2 text-[0.84rem] text-ink-2">
                    {s.is_billable ? 'Se factura' : 'No se factura'} · {serviceName(s.service_id) ?? 'sin prestación propia'}
                  </span>
                </span>
                {canEdit && (
                  <button type="button" onClick={() => setDialog({ kind: 'status', status: s })} className={tertiaryButtonClass}>
                    Editar
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Modal title={dialog?.kind === 'rule' && dialog.rule ? `Editar la regla ${dialog.rule.position}` : 'Agregar regla'} open={dialog?.kind === 'rule'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'rule' && <RuleForm rule={dialog.rule} statuses={statuses.data ?? []} onDone={refresh} />}
      </Modal>
      <Modal title="Quitar la regla" open={dialog?.kind === 'delete'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'delete' && <DeleteRule rule={dialog.rule} onDone={refresh} />}
      </Modal>
      <Modal title={dialog?.kind === 'status' ? dialog.status.name : ''} open={dialog?.kind === 'status'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'status' && <StatusForm status={dialog.status} onDone={refresh} />}
      </Modal>
    </>
  )
}

function RuleForm({ rule, statuses, onDone }: { rule?: CoverageRule | undefined; statuses: PatientStatusRow[]; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const payers = useQuery({ queryKey: ['payers', current.id], queryFn: () => listPayers(current.id) })
  const services = useQuery({ queryKey: ['services', current.id], queryFn: () => listServices(current.id) })
  const [payerOperator, setPayerOperator] = useState(rule?.payer_operator ?? 'any')
  const [payerId, setPayerId] = useState(rule?.payer_id ?? '')
  const [statusIds, setStatusIds] = useState<string[]>(rule?.statuses.map((s) => s.status_id) ?? [])
  const [modality, setModality] = useState(rule?.modality ?? 'any')
  const [frequency, setFrequency] = useState(rule?.min_weekly_frequency?.toString() ?? '')
  const [resultKind, setResultKind] = useState(rule?.result_kind ?? 'service')
  const [serviceId, setServiceId] = useState(rule?.service_id ?? '')
  const freq = frequency.trim() === '' ? null : Number(frequency)
  const invalid =
    (payerOperator !== 'any' && payerId === '') ||
    (resultKind === 'service' && serviceId === '') ||
    (freq !== null && (!Number.isInteger(freq) || freq < 1 || freq > 14))
  const mutation = useMutation({
    mutationFn: () =>
      saveCoverageRule(current.id, { payerOperator, payerId, statusIds, modality, minWeeklyFrequency: freq, resultKind, serviceId }, rule?.id),
    onSuccess: () => onDone(rule === undefined ? 'Agregamos la regla al final.' : `Guardamos la regla ${rule.position}.`),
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
      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-[0.84rem] font-semibold">Obra social</legend>
        <div className="flex gap-2">
          <select aria-label="Condición de obra social" value={payerOperator} onChange={(e) => setPayerOperator(e.target.value)} className={`${selectClass} w-36`}>
            {payerOperators.map((o) => (
              <option key={o} value={o}>
                {payerOperatorLabels[o]}
              </option>
            ))}
          </select>
          {payerOperator !== 'any' && (
            <select aria-label="Obra social" value={payerId} onChange={(e) => setPayerId(e.target.value)} className={selectClass}>
              <option value="">Elegí…</option>
              {(payers.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[0.84rem] font-semibold">Estado del paciente (ninguno marcado: cualquiera)</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          {statuses.map((s) => (
            <label key={s.id} className="flex min-h-10 items-center gap-2">
              <input
                type="checkbox"
                checked={statusIds.includes(s.id)}
                onChange={(e) => setStatusIds(e.target.checked ? [...statusIds, s.id] : statusIds.filter((id) => id !== s.id))}
              />
              {s.name}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ruleModality" className="text-[0.84rem] font-semibold">
            Modalidad
          </label>
          <select id="ruleModality" value={modality} onChange={(e) => setModality(e.target.value)} className={selectClass}>
            {modalities.map((m) => (
              <option key={m} value={m}>
                {modalityLabels[m]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ruleFrequency" className="text-[0.84rem] font-semibold">
            Turnos por semana, como mínimo
          </label>
          <input id="ruleFrequency" inputMode="numeric" value={frequency} placeholder="Sin condición" onChange={(e) => setFrequency(e.target.value)} className={selectClass} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ruleResult" className="text-[0.84rem] font-semibold">
          Entonces se presenta
        </label>
        <select
          id="ruleResult"
          value={resultKind === 'service' ? serviceId : '__status__'}
          onChange={(e) => {
            if (e.target.value === '__status__') setResultKind('patient_status')
            else {
              setResultKind('service')
              setServiceId(e.target.value)
            }
          }}
          className={selectClass}
        >
          <option value="">Elegí una prestación…</option>
          {(services.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
          <option value="__status__">La prestación del estado del paciente</option>
        </select>
      </div>
      {rule !== undefined && <p className="text-[0.84rem] text-ink-3">La regla anterior queda en la historia; la nueva toma su lugar.</p>}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || invalid} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar regla'}
      </button>
    </form>
  )
}

function DeleteRule({ rule, onDone }: { rule: CoverageRule; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => deleteCoverageRule(current.id, rule.id), onSuccess: () => onDone(`Quitamos la regla ${rule.position}.`) })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        Regla {rule.position}: {ruleConditions(rule)} → {ruleResult(rule)}. Las de abajo suben un lugar. Cambia lo que se factura desde hoy.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Quitando…' : 'Quitar la regla'}
      </button>
    </div>
  )
}

function StatusForm({ status, onDone }: { status: PatientStatusRow; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const services = useQuery({ queryKey: ['services', current.id], queryFn: () => listServices(current.id) })
  const [serviceId, setServiceId] = useState(status.service_id ?? '')
  const [billable, setBillable] = useState(status.is_billable)
  const mutation = useMutation({
    mutationFn: () => setStatusBilling(current.id, status.id, serviceId === '' ? null : serviceId, billable),
    onSuccess: () => onDone(`Guardamos ${status.name}.`),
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
      <label className="flex min-h-10 items-center gap-2">
        <input type="checkbox" checked={billable} onChange={(e) => setBillable(e.target.checked)} />
        Los pacientes en este estado se facturan y piden autorización
      </label>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="statusService" className="text-[0.84rem] font-semibold">
          Prestación del estado
        </label>
        <select id="statusService" value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={selectClass}>
          <option value="">Sin prestación propia</option>
          {(services.data ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}
