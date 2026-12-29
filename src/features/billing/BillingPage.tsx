import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass } from '../../components/Panel'
import { MonthPicker } from '../authorizations/MonthPicker'
import { authorizationStatusLabels, type AuthorizationStatus } from '../authorizations/authorizationRules'
import { monthLabel, monthOf, shiftMonth } from '../authorizations/periodRules'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate, todayInMendoza } from '../patients/patientRules'
import { mendozaDateTime } from '../schedule/agendaRules'
import { formatMoney } from '../services/serviceRules'
import { closePeriod, downloadText, getBillingPreview, recordExport, reopenPeriod } from './billingApi'
import {
  billingCsv,
  billingRoles,
  csvFileName,
  formatQuantity,
  grandTotal,
  groupByPayer,
  problemHelp,
  problemLabels,
  problems,
  reopenRoles,
  type BillingPreview,
  type PayerGroup,
} from './billingRules'

/** Prefacturación del mes y cierre de período (flujo 19, ADR 0023). */
export function BillingPage() {
  const { current } = useInstitution()
  const canSee = current.roles.some((r) => billingRoles.includes(r.code))
  const canReopen = current.roles.some((r) => reopenRoles.includes(r.code))
  const today = todayInMendoza()
  // Se abre en el mes pasado: es el que se prefactura.
  const [period, setPeriod] = useState(shiftMonth(monthOf(today), -1))
  const [dialog, setDialog] = useState<'close' | 'reopen' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const queryClient = useQueryClient()
  const preview = useQuery({ queryKey: ['billing', current.id, period], enabled: canSee, queryFn: () => getBillingPreview(current.id, period) })
  const exporting = useMutation({
    mutationFn: async (group: PayerGroup | null) => {
      if (preview.data === undefined) return
      await recordExport(current.id, period, group?.payerId ?? null)
      const lines = group === null ? preview.data.lines : group.lines
      downloadText(csvFileName(period, group?.payerName ?? null), billingCsv(lines, monthLabel(period)))
    },
  })

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['billing', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['authorization-board', current.id] })
  }

  if (!canSee) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Prefacturación</h1>
        <p className="mt-2 text-ink-2">Esta sección es para Dirección y Administración.</p>
      </section>
    )
  }

  const data = preview.data
  const groups = data !== undefined ? groupByPayer(data.lines) : []
  const pending = data !== undefined ? problems(data.lines) : []
  const total = grandTotal(groups)
  const isEstimate = data?.state === 'estimate'

  return (
    <section className="flex max-w-[1100px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Prefacturación</h1>
          <p className="mt-1 text-ink-2">Qué se le presenta a cada obra social y por cuánto.</p>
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
      {exporting.isError && <Notice tone="danger">{exporting.error.message}</Notice>}

      {preview.isError ? (
        <Notice tone="danger">{preview.error.message}</Notice>
      ) : data === undefined ? (
        <p role="status" className="text-ink-3">
          Calculando…
        </p>
      ) : (
        <>
          <StateBanner data={data} canReopen={canReopen} pending={pending.length} onClose={() => setDialog('close')} onReopen={() => setDialog('reopen')} />

          {pending.length > 0 && (
            <Panel title={`Para resolver (${pending.length})`}>
              <ul className="flex flex-col gap-2">
                {pending.map((l) => (
                  <li key={l.patientId} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2 last:border-b-0">
                    <span>
                      <Link to={`/pacientes/${l.patientId}`} className="font-semibold hover:underline">
                        {l.patientName}
                      </Link>
                      <span className="ml-2 rounded-full bg-warn-soft px-2 py-0.5 text-[0.78rem] font-semibold text-warn">{l.problem !== null && problemLabels[l.problem]}</span>
                    </span>
                    <span className="text-[0.84rem] text-ink-2">
                      {l.payerName ?? 'Sin obra social'} · {l.problem !== null && problemHelp[l.problem]}
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {groups.length === 0 ? (
            <p className="text-ink-2">No hay nada para facturar en {monthLabel(period)}.</p>
          ) : (
            groups.map((g) => (
              <Panel
                key={g.payerId ?? 'none'}
                title={`${g.payerName} · ${formatMoney(g.total)}`}
                action={
                  !isEstimate ? (
                    <button type="button" disabled={exporting.isPending} onClick={() => exporting.mutate(g)} className={secondaryButtonClass}>
                      Bajar a Excel
                    </button>
                  ) : undefined
                }
              >
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-[0.88rem]">
                    <thead>
                      <tr className="border-b border-line text-left text-[0.8rem] text-ink-3">
                        <th className="py-1.5 font-semibold">Paciente</th>
                        <th className="py-1.5 font-semibold">Prestación</th>
                        <th className="py-1.5 text-right font-semibold">Cantidad</th>
                        <th className="py-1.5 text-right font-semibold">Precio</th>
                        <th className="py-1.5 text-right font-semibold">Importe</th>
                        <th className="py-1.5 pl-3 font-semibold">Autorización</th>
                      </tr>
                    </thead>
                    <tbody>
                      {g.lines.map((l) => (
                        <tr key={l.patientId} className="border-b border-line last:border-b-0">
                          <td className="py-1.5">
                            <Link to={`/pacientes/${l.patientId}`} className="hover:underline">
                              {l.patientName}
                            </Link>
                          </td>
                          <td className="py-1.5">
                            {l.serviceName}
                            {l.source === 'exception' && <span className="ml-2 rounded-full bg-primary-soft px-2 text-[0.76rem] font-semibold text-primary">Excepción</span>}
                          </td>
                          <td className="py-1.5 text-right tabular-nums">{formatQuantity(l.quantity)}</td>
                          <td className="py-1.5 text-right tabular-nums">{l.unitPrice !== null ? formatMoney(l.unitPrice) : '—'}</td>
                          <td className="py-1.5 text-right font-semibold tabular-nums">{formatMoney(l.amount)}</td>
                          <td className="py-1.5 pl-3 text-ink-2">
                            {l.authorizationStatus !== null ? authorizationStatusLabels[l.authorizationStatus as AuthorizationStatus] : 'Sin pedido'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            ))
          )}

          {groups.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-5 py-4 shadow-card">
              <p className="text-[1.1rem]">
                {isEstimate ? 'Total estimado' : 'Total'}: <strong className="font-semibold">{formatMoney(total)}</strong>
              </p>
              {!isEstimate && (
                <button type="button" disabled={exporting.isPending} onClick={() => exporting.mutate(null)} className={secondaryButtonClass}>
                  Bajar todo a Excel
                </button>
              )}
            </div>
          )}
        </>
      )}

      <Modal title={`Cerrar ${monthLabel(period)}`} open={dialog === 'close'} onClose={() => setDialog(null)}>
        {dialog === 'close' && data !== undefined && <CloseForm period={period} total={total} patients={groups.reduce((n, g) => n + g.lines.length, 0)} onDone={done} />}
      </Modal>
      <Modal title={`Reabrir ${monthLabel(period)}`} open={dialog === 'reopen'} onClose={() => setDialog(null)}>
        {dialog === 'reopen' && <ReopenForm period={period} onDone={done} />}
      </Modal>
    </section>
  )
}

function closedLabel(instant: string): string {
  const { date, time } = mendozaDateTime(instant)
  return `${formatDate(date)} a las ${time}`
}

function StateBanner(props: { data: BillingPreview; canReopen: boolean; pending: number; onClose: () => void; onReopen: () => void }) {
  const { data } = props
  if (data.state === 'estimate') {
    return <Notice tone="warn">Estimado, no es una prefacturación: frecuencia semanal de cada paciente por las semanas del mes, con los precios de hoy.</Notice>
  }
  if (data.state === 'current') {
    return <Notice tone="warn">Mes en curso: se calcula con lo atendido hasta hoy. Se cierra cuando termina.</Notice>
  }
  if (data.state === 'closed') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-ok-soft px-4 py-3 text-ok">
        <p className="text-[0.9rem]">
          <strong className="font-semibold">Cerrado</strong>
          {data.closedAt !== null && ` el ${closedLabel(data.closedAt)}`}
          {data.closedBy !== null && ` por ${data.closedBy}`}. Es la foto del cierre: no cambia aunque cambien los turnos, las reglas o los precios.
        </p>
        {props.canReopen && (
          <button type="button" onClick={props.onReopen} className={secondaryButtonClass}>
            Reabrir
          </button>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-card">
      <p className="text-[0.9rem] text-ink-2">
        Mes terminado, sin cerrar.{' '}
        {props.pending > 0 ? <strong className="font-semibold text-warn">Para cerrarlo, resolvé los pacientes de abajo.</strong> : 'Al cerrarlo, las autorizaciones pasan a Presentada.'}
        {data.lastReopen !== null && ` Se reabrió: ${data.lastReopen.reason}.`}
      </p>
      <button type="button" disabled={props.pending > 0} onClick={props.onClose} className={`px-4 ${primaryButtonClass} disabled:cursor-not-allowed`}>
        Cerrar el período
      </button>
    </div>
  )
}

function CloseForm({ period, total, patients, onDone }: { period: string; total: number; patients: number; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({
    mutationFn: () => closePeriod(current.id, period),
    onSuccess: (r) =>
      onDone(
        `Cerramos ${monthLabel(period)}: ${r.patients} pacientes por ${formatMoney(r.total)}. ${r.submittedAuthorizations === 1 ? '1 autorización pasó' : `${r.submittedAuthorizations} autorizaciones pasaron`} a Presentada.`,
      ),
  })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        {patients} {patients === 1 ? 'paciente' : 'pacientes'} por {formatMoney(total)}. Desde que lo cierres, los turnos, las autorizaciones (salvo el cobro) y los precios de{' '}
        {monthLabel(period)} no se modifican. Solo Dirección puede reabrirlo, con motivo.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Cerrando…' : 'Cerrar el período'}
      </button>
    </div>
  )
}

function ReopenForm({ period, onDone }: { period: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [reason, setReason] = useState('')
  const mutation = useMutation({ mutationFn: () => reopenPeriod(current.id, period, reason), onSuccess: () => onDone(`Reabrimos ${monthLabel(period)}.`) })
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (reason.trim() !== '') mutation.mutate()
      }}
    >
      <p className="text-ink-2">La foto del cierre queda guardada. Las autorizaciones Presentadas que no se cobraron vuelven a Autorizada.</p>
      <FormField id="reopenReason" label="Motivo" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || reason.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Reabriendo…' : 'Reabrir'}
      </button>
    </form>
  )
}
