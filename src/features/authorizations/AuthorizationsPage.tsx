import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { secondaryButtonClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate, todayInMendoza } from '../patients/patientRules'
import { formatMoney, parseMoney } from '../services/serviceRules'
import { authorizationStatusLabels, authorizationManagerRoles, boardColumns, boardSummary, itemAlerts, usageLabel, type BoardItem, type ToRequest } from './authorizationRules'
import { authorizationHistory, getBoard, registerPayment, requestAuthorization, rerequestAuthorization, respondAuthorization } from './authorizationsApi'
import { MonthPicker } from './MonthPicker'
import { monthLabel, monthOf, periodKind } from './periodRules'

/** Tablero de autorizaciones mes por mes (flujo 18, ADR 0022). */
export function AuthorizationsPage() {
  const { current } = useInstitution()
  const canManage = current.roles.some((r) => authorizationManagerRoles.includes(r.code))
  const today = todayInMendoza()
  const [period, setPeriod] = useState(monthOf(today))
  const [selected, setSelected] = useState<BoardItem | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const board = useQuery({ queryKey: ['authorization-board', current.id, period], enabled: canManage, queryFn: () => getBoard(current.id, period) })
  const request = useMutation({
    mutationFn: (p: ToRequest) => requestAuthorization(current.id, p.patientId, period),
    onSuccess: (_d, p) => done(`Registramos el pedido de ${p.patientName}: queda Solicitada.`),
  })

  function done(message: string) {
    setSelected(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['authorization-board', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['authorization-alerts', current.id] })
  }

  if (!canManage) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Autorizaciones</h1>
        <p className="mt-2 text-ink-2">Esta sección es para Dirección y Administración.</p>
      </section>
    )
  }

  const kind = periodKind(period, today)
  const summary = board.data !== undefined ? boardSummary(board.data) : null

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Autorizaciones</h1>
          <p className="mt-1 text-ink-2">
            {kind === 'past'
              ? 'Mes terminado: se avanzan los estados y, si ya se cerró, solo se registra el cobro.'
              : kind === 'future'
                ? 'Mes futuro: se pueden registrar pedidos con anticipación.'
                : 'Lo que se pidió este mes, cuánto se usó y qué falta pedir.'}
          </p>
        </div>
        <MonthPicker
          period={period}
          today={today}
          onChange={(p) => {
            setNotice(null)
            setPeriod(p)
          }}
        />
      </div>
      {notice !== null && <Notice tone="ok">{notice}</Notice>}
      {request.isError && <Notice tone="danger">{request.error.message}</Notice>}
      {summary !== null && (summary.expiring > 0 || summary.exceeded > 0 || summary.awaiting > 0) && (
        <Notice tone="warn">
          {[
            summary.expiring > 0 && `${summary.expiring} por vencer o vencidas`,
            summary.exceeded > 0 && `${summary.exceeded} excedidas`,
            summary.awaiting > 0 && `${summary.awaiting} sin respuesta`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Notice>
      )}

      {board.isError ? (
        <Notice tone="danger">{board.error.message}</Notice>
      ) : board.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3 xl:grid-cols-6">
          {boardColumns(board.data).map((col) => (
            <section key={col.key} aria-label={col.label} className="flex flex-col gap-2 rounded-card bg-sunk p-3">
              <h2 className="flex items-center justify-between text-[0.92rem] font-semibold">
                {col.label}
                <span className="rounded-full bg-surface px-2 text-[0.8rem] text-ink-2">{col.count}</span>
              </h2>
              {col.key === 'toRequest'
                ? board.data.toRequest.map((p) => (
                    <article key={p.patientId} className="rounded-control border border-line bg-surface p-2.5 text-[0.86rem]">
                      <Link to={`/pacientes/${p.patientId}`} className="font-semibold hover:underline">
                        {p.patientName}
                      </Link>
                      <p className="text-ink-2">
                        {p.payerName} · {p.undefined ? <strong className="font-semibold text-warn">No definido</strong> : p.serviceName}
                      </p>
                      {!p.undefined && (
                        <button type="button" disabled={request.isPending} onClick={() => request.mutate(p)} className={`mt-1 ${tertiaryButtonClass} px-0`}>
                          Registrar pedido
                        </button>
                      )}
                    </article>
                  ))
                : board.data.items
                    .filter((i) => i.status === col.key)
                    .map((i) => (
                      <button
                        key={i.id}
                        type="button"
                        onClick={() => setSelected(i)}
                        className="rounded-control border border-line bg-surface p-2.5 text-left text-[0.86rem] hover:border-primary"
                      >
                        <span className="block font-semibold">{i.patientName}</span>
                        <span className="block text-ink-2">
                          {i.payerName} · {i.serviceName}
                        </span>
                        <span className="block text-ink-2">
                          {usageLabel(i)}
                          {i.expiresOn !== null && ` · vence ${formatDate(i.expiresOn)}`}
                        </span>
                        {itemAlerts(i).map((a) => (
                          <span key={a.text} className={`mt-1 mr-1 inline-block rounded-full px-2 py-0.5 text-[0.76rem] font-semibold ${a.tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn'}`}>
                            {a.text}
                          </span>
                        ))}
                      </button>
                    ))}
              {col.count === 0 && <p className="text-[0.84rem] text-ink-3">Nada.</p>}
            </section>
          ))}
        </div>
      )}

      <Modal title={selected !== null ? `${selected.patientName} · ${monthLabel(period)}` : ''} open={selected !== null} onClose={() => setSelected(null)}>
        {selected !== null && <AuthorizationDetail item={selected} onDone={done} />}
      </Modal>
    </section>
  )
}

function AuthorizationDetail({ item, onDone }: { item: BoardItem; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [mode, setMode] = useState<'view' | 'approve' | 'reject' | 'rerequest' | 'pay'>('view')
  const history = useQuery({ queryKey: ['authorization-history', current.id, item.id], queryFn: () => authorizationHistory(current.id, item.id) })
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-2 gap-3 text-[0.9rem]">
        <div>
          <dt className="text-[0.8rem] text-ink-3">Estado</dt>
          <dd className="font-semibold">{authorizationStatusLabels[item.status]}</dd>
        </div>
        <div>
          <dt className="text-[0.8rem] text-ink-3">Prestación</dt>
          <dd>{item.serviceName}</dd>
        </div>
        <div>
          <dt className="text-[0.8rem] text-ink-3">Uso</dt>
          <dd>{usageLabel(item)}</dd>
        </div>
        <div>
          <dt className="text-[0.8rem] text-ink-3">Vencimiento</dt>
          <dd>{item.expiresOn !== null ? formatDate(item.expiresOn) : '—'}</dd>
        </div>
        {item.payerReference !== null && (
          <div>
            <dt className="text-[0.8rem] text-ink-3">Número de la obra social</dt>
            <dd>{item.payerReference}</dd>
          </div>
        )}
        {item.paidOn !== null && (
          <div>
            <dt className="text-[0.8rem] text-ink-3">Cobro</dt>
            <dd>
              {formatDate(item.paidOn)}
              {item.paidAmount !== null && ` · ${formatMoney(item.paidAmount)}`}
            </dd>
          </div>
        )}
      </dl>
      {itemAlerts(item).length > 0 && <Notice tone="warn">{itemAlerts(item).map((a) => a.text).join(' · ')}</Notice>}

      {mode === 'view' && (
        <div className="flex flex-wrap gap-2">
          {item.status === 'requested' && (
            <>
              <button type="button" onClick={() => setMode('approve')} className={`px-4 ${primaryButtonClass}`}>
                Autorizada
              </button>
              <button type="button" onClick={() => setMode('reject')} className={secondaryButtonClass}>
                No autorizada
              </button>
            </>
          )}
          {item.status === 'rejected' && (
            <button type="button" onClick={() => setMode('rerequest')} className={`px-4 ${primaryButtonClass}`}>
              Volver a pedir
            </button>
          )}
          {item.status === 'submitted' && (
            <button type="button" onClick={() => setMode('pay')} className={`px-4 ${primaryButtonClass}`}>
              Registrar cobro
            </button>
          )}
          {item.status === 'authorized' && <p className="text-[0.84rem] text-ink-3">Pasa a Presentada al cerrar la prefacturación del mes.</p>}
        </div>
      )}
      {mode === 'approve' && <ApproveForm item={item} onDone={onDone} />}
      {(mode === 'reject' || mode === 'rerequest') && <ReasonForm item={item} kind={mode} onDone={onDone} />}
      {mode === 'pay' && <PaymentForm item={item} onDone={onDone} />}

      <details>
        <summary className="cursor-pointer text-[0.88rem] font-semibold text-primary">Historial</summary>
        <ul className="mt-2 flex flex-col gap-1 text-[0.84rem]">
          {(history.data ?? []).map((h) => (
            <li key={h.id}>
              {formatDate(h.changed_at.slice(0, 10))} · {authorizationStatusLabels[h.to_status as keyof typeof authorizationStatusLabels] ?? h.to_status}
              {h.reason !== null && ` · ${h.reason}`}
              <span className="text-ink-3"> · {h.changer?.full_name ?? 'el sistema'}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  )
}

function ApproveForm({ item, onDone }: { item: BoardItem; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [quantity, setQuantity] = useState('')
  const [expiresOn, setExpiresOn] = useState('')
  const [reference, setReference] = useState('')
  const qty = Number(quantity)
  const valid = Number.isInteger(qty) && qty > 0 && expiresOn !== ''
  const mutation = useMutation({
    mutationFn: () => respondAuthorization(current.id, item.id, { approved: true, quantity: qty, expiresOn, payerReference: reference }),
    onSuccess: () => onDone(`${item.patientName}: autorizada por ${qty}.`),
  })
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) mutation.mutate()
      }}
    >
      <FormField id="authQuantity" label="Cantidad autorizada" inputProps={{ inputMode: 'numeric', value: quantity, onChange: (e) => setQuantity(e.target.value) }} />
      <FormField id="authExpires" label="Vence el" inputProps={{ type: 'date', value: expiresOn, onChange: (e) => setExpiresOn(e.target.value) }} />
      <FormField id="authReference" label="Número de la obra social (opcional)" inputProps={{ value: reference, onChange: (e) => setReference(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={!valid || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar: Autorizada'}
      </button>
    </form>
  )
}

function ReasonForm({ item, kind, onDone }: { item: BoardItem; kind: 'reject' | 'rerequest'; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () =>
      kind === 'reject' ? respondAuthorization(current.id, item.id, { approved: false, reason }) : rerequestAuthorization(current.id, item.id, reason),
    onSuccess: () => onDone(kind === 'reject' ? `${item.patientName}: No autorizada.` : `${item.patientName}: se volvió a pedir.`),
  })
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim() !== '') mutation.mutate()
      }}
    >
      <FormField
        id="authReason"
        label={kind === 'reject' ? 'Motivo del rechazo' : 'Con qué respaldo se vuelve a pedir'}
        inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }}
      />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={reason.trim() === '' || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : kind === 'reject' ? 'Guardar: No autorizada' : 'Volver a pedir'}
      </button>
    </form>
  )
}

function PaymentForm({ item, onDone }: { item: BoardItem; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [paidOn, setPaidOn] = useState(todayInMendoza())
  const [amount, setAmount] = useState('')
  const parsed = amount.trim() === '' ? null : parseMoney(amount)
  const mutation = useMutation({
    mutationFn: () => registerPayment(current.id, item.id, paidOn, parsed),
    onSuccess: () => onDone(`${item.patientName}: cobrada.`),
  })
  return (
    <form
      className="flex flex-col gap-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        mutation.mutate()
      }}
    >
      <FormField id="payDate" label="Fecha del cobro" inputProps={{ type: 'date', value: paidOn, onChange: (e) => setPaidOn(e.target.value) }} />
      <FormField id="payAmount" label="Importe cobrado (opcional)" inputProps={{ inputMode: 'decimal', value: amount, onChange: (e) => setAmount(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || (amount.trim() !== '' && parsed === null)} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Registrar cobro'}
      </button>
    </form>
  )
}
