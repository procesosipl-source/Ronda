import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { CoverageRulesPanel } from '../coverage/CoverageRulesPanel'
import { useInstitution } from '../institutions/institutionContext'
import { formatDate, todayInMendoza } from '../patients/patientRules'
import { listPayers } from '../payers/payers'
import { formatMoney, nextPrice, parseMoney, priceHistory, priceManagerRoles, priceOn, serviceUnitLabel, serviceUnitLabels, serviceUnits } from './serviceRules'
import { deactivateService, listPrices, listServices, saveService, setPrice, type Price, type Service } from './servicesApi'

type Dialog = { kind: 'service'; service?: Service } | { kind: 'deactivate'; service: Service } | { kind: 'price'; service: Service } | null

/** Prestaciones y tarifario (ADR 0020): qué se factura y cuánto le cuesta a cada obra social, con vigencias. */
export function ServicesPage() {
  const { current } = useInstitution()
  const canManage = current.roles.some((role) => priceManagerRoles.includes(role.code))
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [payerId, setPayerId] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const today = todayInMendoza()

  const services = useQuery({ queryKey: ['services', current.id], queryFn: () => listServices(current.id) })
  const payers = useQuery({ queryKey: ['payers', current.id], queryFn: () => listPayers(current.id) })
  const activePayers = payers.data ?? []
  const selectedPayer = payerId !== '' ? payerId : (activePayers[0]?.id ?? '')
  const prices = useQuery({
    queryKey: ['prices', current.id, selectedPayer],
    enabled: canManage && selectedPayer !== '',
    queryFn: () => listPrices(current.id, selectedPayer),
  })

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['services', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['prices', current.id] })
  }

  if (!canManage) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Prestaciones y tarifario</h1>
        <p className="mt-2 text-ink-2">Esta sección es para Dirección y Administración.</p>
      </section>
    )
  }

  const byService = (serviceId: string) => (prices.data ?? []).filter((p) => p.service_id === serviceId)
  const payerName = activePayers.find((p) => p.id === selectedPayer)?.name ?? ''

  return (
    <section className="flex max-w-[1100px] flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.6rem] font-semibold">Prestaciones y tarifario</h1>
          <p className="mt-1 text-ink-2">Qué se factura y cuánto paga cada obra social. Un precio nuevo rige desde una fecha y el anterior queda en el historial.</p>
        </div>
        <button type="button" onClick={() => setDialog({ kind: 'service' })} className={`px-4 ${primaryButtonClass}`}>
          Agregar prestación
        </button>
      </div>
      {notice !== null && <Notice tone="ok">{notice}</Notice>}

      <Panel
        title="Tarifario"
        action={
          activePayers.length > 0 ? (
            <select aria-label="Obra social" value={selectedPayer} onChange={(e) => setPayerId(e.target.value)} className={`${selectClass} h-9 w-auto`}>
              {activePayers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : undefined
        }
      >
        {services.isError ? (
          <Notice tone="danger">{services.error.message}</Notice>
        ) : services.isPending || payers.isPending ? (
          <p role="status" className="text-ink-3">
            Cargando…
          </p>
        ) : services.data.length === 0 ? (
          <p className="text-ink-2">Todavía no hay prestaciones. Tocá "Agregar prestación" para cargar la primera.</p>
        ) : activePayers.length === 0 ? (
          <p className="text-ink-2">Primero cargá las obras sociales.</p>
        ) : prices.isError ? (
          <Notice tone="danger">{prices.error.message}</Notice>
        ) : (
          <ul aria-label={`Tarifario de ${payerName}`}>
            {services.data.map((s) => {
              const list = byService(s.id)
              const now = priceOn(list, today)
              const next = nextPrice(list, today)
              const expanded = open === s.id
              return (
                <li key={s.id} className="border-b border-line py-2.5 last:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">
                        {s.name}
                        {s.code !== null && <span className="ml-2 text-[0.84rem] font-normal text-ink-3">Código {s.code}</span>}
                      </p>
                      <p className="text-[0.84rem] text-ink-2">
                        {serviceUnitLabel(s.unit)} ·{' '}
                        {now !== null ? <strong className="font-semibold text-ink">{formatMoney(now.amount)}</strong> : 'Sin precio vigente'}
                        {next !== null && ` · desde el ${formatDate(next.valid_from)}: ${formatMoney(next.amount)}`}
                      </p>
                    </div>
                    <span className="flex flex-wrap gap-1">
                      <button type="button" onClick={() => setDialog({ kind: 'price', service: s })} className={secondaryButtonClass}>
                        {list.length === 0 ? 'Cargar precio' : 'Cambiar precio'}
                      </button>
                      {list.length > 0 && (
                        <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : s.id)} className={tertiaryButtonClass}>
                          {expanded ? 'Ocultar historial' : 'Historial'}
                        </button>
                      )}
                      <button type="button" onClick={() => setDialog({ kind: 'service', service: s })} className={tertiaryButtonClass}>
                        Editar
                      </button>
                      <button type="button" onClick={() => setDialog({ kind: 'deactivate', service: s })} className={tertiaryButtonClass}>
                        Dar de baja
                      </button>
                    </span>
                  </div>
                  {expanded && <History prices={list} />}
                </li>
              )
            })}
          </ul>
        )}
      </Panel>

      <CoverageRulesPanel />

      <Modal title={dialog?.kind === 'service' && dialog.service ? 'Editar prestación' : 'Agregar prestación'} open={dialog?.kind === 'service'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'service' && <ServiceForm service={dialog.service} onDone={done} />}
      </Modal>
      <Modal title="Dar de baja" open={dialog?.kind === 'deactivate'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'deactivate' && <DeactivateForm service={dialog.service} onDone={done} />}
      </Modal>
      <Modal title={`Precio para ${payerName}`} open={dialog?.kind === 'price'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'price' && (
          <PriceForm service={dialog.service} payerId={selectedPayer} current={priceOn(byService(dialog.service.id), today)} onDone={done} />
        )}
      </Modal>
    </section>
  )
}

function History({ prices }: { prices: Price[] }) {
  return (
    <ul className="mt-2 rounded-control bg-sunk px-3 py-2 text-[0.84rem]" aria-label="Historial de precios">
      {priceHistory(prices).map((p) => (
        <li key={p.id} className="flex flex-wrap justify-between gap-2 py-0.5">
          <span>
            {formatDate(p.valid_from)} {p.valid_to !== null ? `al ${formatDate(p.valid_to)}` : 'en adelante'}
          </span>
          <span>
            <strong className="font-semibold">{formatMoney(p.amount)}</strong>
            <span className="ml-2 text-ink-3">cargó {p.creator?.full_name ?? 'alguien'}</span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function ServiceForm({ service, onDone }: { service?: Service | undefined; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [name, setName] = useState(service?.name ?? '')
  const [code, setCode] = useState(service?.code ?? '')
  const [unit, setUnit] = useState(service?.unit ?? 'session')
  const mutation = useMutation({
    mutationFn: () => saveService(current.id, { name, code, unit, serviceId: service?.id }),
    onSuccess: () => onDone(service === undefined ? `Agregamos ${name.trim()}.` : `Guardamos ${name.trim()}.`),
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
      <FormField id="serviceName" label="Nombre" inputProps={{ autoComplete: 'off', value: name, placeholder: 'Por ejemplo: Consulta psicológica', onChange: (e) => setName(e.target.value) }} />
      <FormField id="serviceCode" label="Código (opcional)" inputProps={{ autoComplete: 'off', value: code, placeholder: 'El del nomenclador, si lo tiene', onChange: (e) => setCode(e.target.value) }} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="serviceUnit" className="text-[0.84rem] font-semibold">
          Unidad
        </label>
        <select id="serviceUnit" value={unit} onChange={(e) => setUnit(e.target.value)} className={selectClass}>
          {serviceUnits.map((u) => (
            <option key={u} value={u}>
              {serviceUnitLabels[u]}
            </option>
          ))}
        </select>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || name.trim() === ''} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar'}
      </button>
    </form>
  )
}

function DeactivateForm({ service, onDone }: { service: Service; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const mutation = useMutation({ mutationFn: () => deactivateService(current.id, service.id), onSuccess: () => onDone(`Dimos de baja ${service.name}.`) })
  return (
    <div className="flex flex-col gap-4">
      <p className="text-ink-2">
        <strong className="font-semibold text-ink">{service.name}</strong> deja de ofrecerse. Sus precios y lo ya facturado se conservan.
      </p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="button" onClick={() => mutation.mutate()} disabled={mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Dando de baja…' : 'Dar de baja'}
      </button>
    </div>
  )
}

function PriceForm({ service, payerId, current: now, onDone }: { service: Service; payerId: string; current: Price | null; onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const [amount, setAmount] = useState('')
  const [validFrom, setValidFrom] = useState(todayInMendoza())
  const parsed = parseMoney(amount)
  const mutation = useMutation({
    mutationFn: () => setPrice(current.id, { serviceId: service.id, payerId, amount: parsed as number, validFrom }),
    onSuccess: () => onDone(`Desde el ${formatDate(validFrom)}, ${service.name} cuesta ${formatMoney(parsed as number)}.`),
  })
  return (
    <form
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (parsed !== null) mutation.mutate()
      }}
    >
      <p className="text-ink-2">
        {service.name}
        {now !== null ? ` · hoy cuesta ${formatMoney(now.amount)} (desde el ${formatDate(now.valid_from)}).` : ' · todavía no tiene precio.'}
      </p>
      <FormField
        id="priceAmount"
        label="Precio nuevo"
        error={amount !== '' && parsed === null ? 'Escribí un precio mayor que cero, con hasta dos decimales.' : undefined}
        inputProps={{ inputMode: 'decimal', autoComplete: 'off', value: amount, placeholder: 'Por ejemplo: 15.000', onChange: (e) => setAmount(e.target.value) }}
      />
      <FormField id="priceFrom" label="Rige desde" inputProps={{ type: 'date', value: validFrom, onChange: (e) => setValidFrom(e.target.value) }} />
      {now !== null && <p className="text-[0.84rem] text-ink-3">El precio actual queda en el historial hasta el día anterior.</p>}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={mutation.isPending || parsed === null} className={primaryButtonClass}>
        {mutation.isPending ? 'Guardando…' : 'Guardar precio'}
      </button>
    </form>
  )
}
