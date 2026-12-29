import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Modal } from '../../components/Modal'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel, secondaryButtonClass, selectClass } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { displayName, formatDate } from '../patients/patientRules'
import { searchPatients } from '../patients/patientsApi'
import { listProfessionals, listSites } from '../professionals/professionalsApi'
import { mendozaDateTime } from '../schedule/agendaRules'
import {
  admitPatient,
  bedMap,
  deactivateBed,
  dischargePatient,
  dischargePreview,
  listRooms,
  patientAdmission,
  recordCommunication,
  requestExtension,
  respondExtension,
  saveBed,
  saveRoom,
  setAuthorizedDays,
  transferBed,
} from './inpatientApi'
import {
  bedManagerRoles,
  daysLabel,
  daysProgress,
  dischargeKindLabels,
  dischargeKinds,
  groupByRoom,
  isVisibleAdmission,
  occupancySummary,
  transferRoles,
  warningTone,
  type BedAdmission,
  type BedRow,
} from './inpatientRules'

type Dialog = { kind: 'admit'; bed: BedRow } | { kind: 'detail'; bed: BedRow; admission: BedAdmission } | null

/** Internación (flujos 11, 12 y 13, ADR 0025): mapa de camas, ingreso, días, prórroga, cambio de cama y egreso. */
export function InpatientPage() {
  const { current } = useInstitution()
  const canManage = current.roles.some((r) => bedManagerRoles.includes(r.code))
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const beds = useQuery({ queryKey: ['bed-map', current.id], queryFn: () => bedMap(current.id) })

  const done = (message: string) => {
    setDialog(null)
    setNotice(message)
    void queryClient.invalidateQueries({ queryKey: ['bed-map', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['inpatient-rooms', current.id] })
    void queryClient.invalidateQueries({ queryKey: ['patient-admission'] })
  }

  if (beds.data === null) {
    return (
      <section>
        <h1 className="text-[1.6rem] font-semibold">Internación</h1>
        <p className="mt-2 text-ink-2">Tu rol no ve la internación.</p>
      </section>
    )
  }
  const summary = occupancySummary(beds.data ?? [])

  return (
    <section className="flex max-w-[1200px] flex-col gap-5">
      <div>
        <h1 className="text-[1.6rem] font-semibold">Internación</h1>
        <p className="mt-1 text-ink-2">
          {summary.total === 0 ? 'Todavía no hay camas cargadas.' : `${summary.occupied} de ${summary.total} camas ocupadas · ${summary.free} libres`}
        </p>
      </div>
      {notice !== null && <Notice tone="ok">{notice}</Notice>}
      {beds.isError ? (
        <Notice tone="danger">{beds.error.message}</Notice>
      ) : beds.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : (
        groupByRoom(beds.data).map((room) => (
          <section key={room.roomId} aria-label={room.roomName} className="flex flex-col gap-2">
            <h2 className="text-[1rem] font-semibold">
              {room.roomName} <span className="font-normal text-ink-3">· {room.siteName}</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {room.beds.map((bed) => (
                <BedCard
                  key={bed.bedId}
                  bed={bed}
                  canAdmit={canManage}
                  onAdmit={() => setDialog({ kind: 'admit', bed })}
                  onOpen={(admission) => setDialog({ kind: 'detail', bed, admission })}
                />
              ))}
            </div>
          </section>
        ))
      )}

      {canManage && <RoomsPanel onDone={done} />}

      <Modal title={dialog?.kind === 'admit' ? `Ingreso · ${dialog.bed.roomName} · ${dialog.bed.bedName}` : ''} open={dialog?.kind === 'admit'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'admit' && <AdmitForm bed={dialog.bed} onDone={done} />}
      </Modal>
      <Modal title={dialog?.kind === 'detail' ? dialog.admission.patientName : ''} open={dialog?.kind === 'detail'} onClose={() => setDialog(null)}>
        {dialog?.kind === 'detail' && <AdmissionDetail admission={dialog.admission} freeBeds={(beds.data ?? []).filter((b) => b.admission === null)} onDone={done} />}
      </Modal>
    </section>
  )
}

function BedCard({ bed, canAdmit, onAdmit, onOpen }: { bed: BedRow; canAdmit: boolean; onAdmit: () => void; onOpen: (a: BedAdmission) => void }) {
  const a = bed.admission
  if (a === null) {
    return (
      <div className="flex items-center justify-between rounded-card border border-dashed border-line bg-surface px-4 py-3">
        <span>
          <strong className="font-semibold">{bed.bedName}</strong> <span className="text-ink-3">· libre</span>
        </span>
        {canAdmit && (
          <button type="button" onClick={onAdmit} className={tertiaryButtonClass}>
            Ingresar
          </button>
        )}
      </div>
    )
  }
  if (!isVisibleAdmission(a)) {
    return (
      <div className="rounded-card border border-line bg-sunk px-4 py-3">
        <strong className="font-semibold">{bed.bedName}</strong> <span className="text-ink-3">· ocupada</span>
      </div>
    )
  }
  const tone = warningTone[a.warning]
  return (
    <button type="button" onClick={() => onOpen(a)} className="rounded-card border border-line bg-surface px-4 py-3 text-left shadow-card hover:border-primary">
      <span className="flex items-baseline justify-between gap-2">
        <strong className="font-semibold">{a.patientName}</strong>
        <span className="text-[0.84rem] text-ink-3">{bed.bedName}</span>
      </span>
      <span className="mt-0.5 block text-[0.84rem] text-ink-2">
        {a.payerName ?? 'Sin cobertura'}
        {a.kind === 'involuntary' && ' · Involuntaria'}
      </span>
      <span className="mt-2 block h-2 overflow-hidden rounded-full bg-sunk" aria-hidden="true">
        <span className={`block h-full ${tone.bar}`} style={{ width: `${daysProgress(a)}%` }} />
      </span>
      <span className={`mt-1 block text-[0.84rem] font-semibold ${tone.text}`}>{daysLabel(a)}</span>
      {tone.label !== null && <span className={`block text-[0.8rem] ${tone.text}`}>{a.pendingExtension ? 'Prórroga pedida' : tone.label}</span>}
    </button>
  )
}

function AdmitForm({ bed, onDone }: { bed: BedRow; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [query, setQuery] = useState('')
  const [patient, setPatient] = useState<{ id: string; name: string } | null>(null)
  const [reason, setReason] = useState('')
  const [days, setDays] = useState('')
  const [kind, setKind] = useState('voluntary')
  const [indicatedBy, setIndicatedBy] = useState('')
  const results = useQuery({ queryKey: ['admit-search', current.id, query], enabled: query.trim().length >= 2, queryFn: () => searchPatients(current.id, query) })
  const professionals = useQuery({ queryKey: ['professionals', current.id], queryFn: () => listProfessionals(current.id) })
  const parsedDays = days.trim() === '' ? null : Number(days)
  const invalid = patient === null || reason.trim() === '' || (parsedDays !== null && (!Number.isInteger(parsedDays) || parsedDays < 0))
  const mutation = useMutation({
    mutationFn: () =>
      admitPatient(current.id, { patientId: patient?.id ?? '', bedId: bed.bedId, reason, authorizedDays: parsedDays, kind, indicatedBy: indicatedBy === '' ? null : indicatedBy }),
    onSuccess: () => onDone(`Ingresó ${patient?.name ?? ''} a ${bed.roomName} · ${bed.bedName}.`),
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
      {patient === null ? (
        <div className="flex flex-col gap-2">
          <FormField id="admitSearch" label="Paciente" inputProps={{ value: query, placeholder: 'Apellido, nombre o documento', autoComplete: 'off', onChange: (e) => setQuery(e.target.value) }} />
          <ul className="flex max-h-48 flex-col overflow-y-auto">
            {(results.data ?? []).map((p) => (
              <li key={p.id}>
                <button type="button" onClick={() => setPatient({ id: p.id, name: displayName(p) })} className="w-full rounded-control px-2 py-1.5 text-left hover:bg-sunk">
                  {p.last_name}, {p.chosen_name ?? p.first_name} <span className="text-[0.84rem] text-ink-3">· {p.document_number}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p>
          Paciente: <strong className="font-semibold">{patient.name}</strong>{' '}
          <button type="button" onClick={() => setPatient(null)} className={tertiaryButtonClass}>
            Cambiar
          </button>
        </p>
      )}
      <FormField id="admitReason" label="Motivo de la internación" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      <FormField
        id="admitDays"
        label="Días autorizados (vacío si es una urgencia sin autorización)"
        inputProps={{ inputMode: 'numeric', value: days, onChange: (e) => setDays(e.target.value) }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admitKind" className="text-[0.84rem] font-semibold">
            Tipo
          </label>
          <select id="admitKind" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass}>
            <option value="voluntary">Voluntaria</option>
            <option value="involuntary">Involuntaria (Ley 26.657)</option>
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="admitIndicated" className="text-[0.84rem] font-semibold">
            La indicó
          </label>
          <select id="admitIndicated" value={indicatedBy} onChange={(e) => setIndicatedBy(e.target.value)} className={selectClass}>
            <option value="">Sin dato</option>
            {(professionals.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.first_name} {p.last_name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {kind === 'involuntary' && <Notice tone="warn">Después del ingreso, registrá las comunicaciones obligatorias desde el detalle de la internación.</Notice>}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={invalid || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Registrando…' : 'Registrar el ingreso'}
      </button>
    </form>
  )
}

type DetailMode = 'view' | 'days' | 'extension' | 'respond' | 'transfer' | 'communication' | 'discharge'

function AdmissionDetail({ admission, freeBeds, onDone }: { admission: BedAdmission; freeBeds: BedRow[]; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const roles = current.roles.map((r) => r.code)
  const canManage = roles.some((r) => bedManagerRoles.includes(r))
  const canTransfer = roles.some((r) => transferRoles.includes(r))
  const [mode, setMode] = useState<DetailMode>('view')
  const detail = useQuery({ queryKey: ['patient-admission', current.id, admission.patientId], queryFn: () => patientAdmission(current.id, admission.patientId) })
  const d = detail.data ?? null
  const pendingExtension = d?.extensions.find((e) => e.status === 'requested')
  const tone = warningTone[admission.warning]

  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className={`font-semibold ${tone.text}`}>{daysLabel(admission)}</p>
        <p className="text-[0.88rem] text-ink-2">
          Ingresó el {formatDate(mendozaDateTime(admission.admittedAt).date)} · {admission.payerName ?? 'Sin cobertura'}
          {d?.indicatedBy != null && ` · la indicó ${d.indicatedBy}`}
        </p>
        {d !== null && <p className="mt-1 text-[0.88rem]">Motivo: {d.reason}</p>}
        <Link to={`/pacientes/${admission.patientId}`} className={`${tertiaryButtonClass} -ml-3`}>
          Abrir la ficha
        </Link>
      </div>

      {d !== null && d.extensions.length > 0 && (
        <div>
          <h3 className="text-[0.9rem] font-semibold">Prórrogas</h3>
          <ul className="mt-1 text-[0.84rem]">
            {d.extensions.map((e) => (
              <li key={e.id}>
                {formatDate(mendozaDateTime(e.requestedAt).date)} · {e.requestedDays} días pedidos ·{' '}
                {e.status === 'requested' ? 'esperando respuesta' : e.status === 'approved' ? `aprobados ${e.approvedDays}` : `rechazada${e.responseReason !== null ? `: ${e.responseReason}` : ''}`}
              </li>
            ))}
          </ul>
        </div>
      )}
      {d !== null && admission.kind === 'involuntary' && (
        <div>
          <h3 className="text-[0.9rem] font-semibold">Comunicaciones (internación involuntaria)</h3>
          {d.communications.length === 0 ? (
            <p className="text-[0.84rem] text-warn">Todavía no hay comunicaciones registradas.</p>
          ) : (
            <ul className="mt-1 text-[0.84rem]">
              {d.communications.map((c) => (
                <li key={`${c.recipient}${c.communicatedAt}`}>
                  {formatDate(mendozaDateTime(c.communicatedAt).date)} · {c.recipient}
                  {c.notes !== null && ` · ${c.notes}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {mode === 'view' && (
        <div className="flex flex-wrap gap-2">
          {canManage && admission.authorized === null && (
            <button type="button" onClick={() => setMode('days')} className={secondaryButtonClass}>
              Cargar días autorizados
            </button>
          )}
          {canManage && pendingExtension === undefined && (
            <button type="button" onClick={() => setMode('extension')} className={secondaryButtonClass}>
              Pedir prórroga
            </button>
          )}
          {canManage && pendingExtension !== undefined && (
            <button type="button" onClick={() => setMode('respond')} className={secondaryButtonClass}>
              Respuesta de la prórroga
            </button>
          )}
          {canTransfer && (
            <button type="button" onClick={() => setMode('transfer')} className={secondaryButtonClass}>
              Cambiar de cama
            </button>
          )}
          {admission.kind === 'involuntary' && (
            <button type="button" onClick={() => setMode('communication')} className={secondaryButtonClass}>
              Registrar comunicación
            </button>
          )}
          <button type="button" onClick={() => setMode('discharge')} className={`px-4 ${primaryButtonClass}`}>
            Registrar egreso
          </button>
        </div>
      )}
      {mode === 'days' && <DaysForm admissionId={admission.id} onDone={onDone} />}
      {mode === 'extension' && <ExtensionForm admissionId={admission.id} onDone={onDone} />}
      {mode === 'respond' && pendingExtension !== undefined && <RespondForm extensionId={pendingExtension.id} requested={pendingExtension.requestedDays} onDone={onDone} />}
      {mode === 'transfer' && <TransferForm admissionId={admission.id} freeBeds={freeBeds} onDone={onDone} />}
      {mode === 'communication' && <CommunicationForm admissionId={admission.id} onDone={onDone} />}
      {mode === 'discharge' && <DischargeForm admission={admission} onDone={onDone} />}
    </div>
  )
}

function DaysForm({ admissionId, onDone }: { admissionId: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [days, setDays] = useState('')
  const n = Number(days)
  const valid = days.trim() !== '' && Number.isInteger(n) && n >= 0
  const mutation = useMutation({ mutationFn: () => setAuthorizedDays(current.id, admissionId, n), onSuccess: () => onDone(`Cargamos ${n} días autorizados.`) })
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (valid) mutation.mutate() }}>
      <FormField id="authDays" label="Días autorizados por la obra social" inputProps={{ inputMode: 'numeric', value: days, onChange: (e) => setDays(e.target.value) }} />
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={!valid || mutation.isPending} className={primaryButtonClass}>
        Guardar
      </button>
    </form>
  )
}

function ExtensionForm({ admissionId, onDone }: { admissionId: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [days, setDays] = useState('')
  const [reason, setReason] = useState('')
  const n = Number(days)
  const valid = Number.isInteger(n) && n > 0 && reason.trim() !== ''
  const mutation = useMutation({ mutationFn: () => requestExtension(current.id, admissionId, n, reason), onSuccess: () => onDone(`Registramos el pedido de prórroga por ${n} días.`) })
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (valid) mutation.mutate() }}>
      <FormField id="extDays" label="Días que se piden" inputProps={{ inputMode: 'numeric', value: days, onChange: (e) => setDays(e.target.value) }} />
      <FormField id="extReason" label="Motivo clínico" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      <p className="text-[0.84rem] text-ink-3">El informe que la respalda lo escribe el profesional como evolución.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={!valid || mutation.isPending} className={primaryButtonClass}>
        Registrar el pedido
      </button>
    </form>
  )
}

function RespondForm({ extensionId, requested, onDone }: { extensionId: string; requested: number; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [approved, setApproved] = useState(true)
  const [days, setDays] = useState(String(requested))
  const [reason, setReason] = useState('')
  const n = Number(days)
  const valid = approved ? Number.isInteger(n) && n > 0 : reason.trim() !== ''
  const mutation = useMutation({
    mutationFn: () => respondExtension(current.id, extensionId, approved, approved ? n : null, reason),
    onSuccess: () => onDone(approved ? `Se sumaron ${n} días.` : 'Registramos el rechazo de la prórroga.'),
  })
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (valid) mutation.mutate() }}>
      <div className="flex gap-4">
        <label className="flex min-h-10 items-center gap-2">
          <input type="radio" checked={approved} onChange={() => setApproved(true)} /> Aprobada
        </label>
        <label className="flex min-h-10 items-center gap-2">
          <input type="radio" checked={!approved} onChange={() => setApproved(false)} /> Rechazada
        </label>
      </div>
      {approved ? (
        <FormField id="respDays" label="Días aprobados" inputProps={{ inputMode: 'numeric', value: days, onChange: (e) => setDays(e.target.value) }} />
      ) : (
        <FormField id="respReason" label="Motivo del rechazo" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={!valid || mutation.isPending} className={primaryButtonClass}>
        Guardar la respuesta
      </button>
    </form>
  )
}

function TransferForm({ admissionId, freeBeds, onDone }: { admissionId: string; freeBeds: BedRow[]; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [bedId, setBedId] = useState('')
  const target = freeBeds.find((b) => b.bedId === bedId)
  const mutation = useMutation({
    mutationFn: () => transferBed(current.id, admissionId, bedId),
    onSuccess: () => onDone(`Cambiamos de cama: ahora está en ${target?.roomName ?? ''} · ${target?.bedName ?? ''}.`),
  })
  if (freeBeds.length === 0) return <Notice tone="warn">No hay camas libres.</Notice>
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (bedId !== '') mutation.mutate() }}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="transferBed" className="text-[0.84rem] font-semibold">
          Cama nueva
        </label>
        <select id="transferBed" value={bedId} onChange={(e) => setBedId(e.target.value)} className={selectClass}>
          <option value="">Elegí…</option>
          {freeBeds.map((b) => (
            <option key={b.bedId} value={b.bedId}>
              {b.roomName} · {b.bedName}
            </option>
          ))}
        </select>
      </div>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={bedId === '' || mutation.isPending} className={primaryButtonClass}>
        Cambiar de cama
      </button>
    </form>
  )
}

function CommunicationForm({ admissionId, onDone }: { admissionId: string; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const [recipient, setRecipient] = useState('')
  const [notes, setNotes] = useState('')
  const mutation = useMutation({
    mutationFn: () => recordCommunication(current.id, admissionId, recipient, new Date().toISOString(), notes),
    onSuccess: () => onDone('Registramos la comunicación.'),
  })
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (recipient.trim() !== '') mutation.mutate() }}>
      <FormField id="commRecipient" label="A quién se comunicó" inputProps={{ value: recipient, placeholder: 'Por ejemplo: Juzgado, Órgano de Revisión', onChange: (e) => setRecipient(e.target.value) }} />
      <FormField id="commNotes" label="Detalle (opcional)" inputProps={{ value: notes, onChange: (e) => setNotes(e.target.value) }} />
      <p className="text-[0.8rem] text-ink-3">Queda con la hora de ahora. El encuadre legal exacto se está validando con especialistas.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={recipient.trim() === '' || mutation.isPending} className={primaryButtonClass}>
        Registrar
      </button>
    </form>
  )
}

function DischargeForm({ admission, onDone }: { admission: BedAdmission; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const onlyWithdrawal = !current.roles.some((r) => ['director', 'administration', 'professional'].includes(r.code))
  const [kind, setKind] = useState(onlyWithdrawal ? 'voluntary_withdrawal' : 'medical')
  const [reason, setReason] = useState('')
  const preview = useQuery({ queryKey: ['discharge-preview', current.id, admission.id], queryFn: () => dischargePreview(current.id, admission.id) })
  const mutation = useMutation({
    mutationFn: () => dischargePatient(current.id, admission.id, kind, reason),
    onSuccess: (w) =>
      onDone(
        `Registramos el egreso de ${admission.patientName}. La cama quedó libre.${w.draftNotes > 0 ? ` Quedan ${w.draftNotes} evoluciones sin firmar.` : ''}${w.activeOrders > 0 ? ` Se suspendieron ${w.activeOrders} esquemas de medicación.` : ''}`,
      ),
  })
  const w = preview.data
  const pending = w != null ? [w.draftNotes > 0 && `${w.draftNotes} evoluciones sin firmar`, w.activeOrders > 0 && `${w.activeOrders} esquemas de medicación vigentes (se suspenden con motivo egreso)`, w.pendingDoses > 0 && `${w.pendingDoses} tomas sin registrar`].filter(Boolean) : []
  return (
    <form className="flex flex-col gap-3" noValidate onSubmit={(e) => { e.preventDefault(); if (reason.trim() !== '') mutation.mutate() }}>
      {pending.length > 0 && <Notice tone="warn">Antes de cerrar: {pending.join(' · ')}. No bloquea el egreso; queda visible para completarlo.</Notice>}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="dischargeKind" className="text-[0.84rem] font-semibold">
          Tipo de egreso
        </label>
        <select id="dischargeKind" value={kind} onChange={(e) => setKind(e.target.value)} className={selectClass} disabled={onlyWithdrawal}>
          {dischargeKinds.map((k) => (
            <option key={k} value={k}>
              {dischargeKindLabels[k]}
            </option>
          ))}
        </select>
      </div>
      <FormField id="dischargeReason" label="Motivo" inputProps={{ value: reason, onChange: (e) => setReason(e.target.value) }} />
      <p className="text-[0.84rem] text-ink-3">La epicrisis la escribe el médico como evolución y se firma como cualquier otra.</p>
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
      <button type="submit" disabled={reason.trim() === '' || mutation.isPending} className={primaryButtonClass}>
        {mutation.isPending ? 'Registrando…' : 'Registrar el egreso'}
      </button>
    </form>
  )
}

function RoomsPanel({ onDone }: { onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const rooms = useQuery({ queryKey: ['inpatient-rooms', current.id], queryFn: () => listRooms(current.id) })
  const sites = useQuery({ queryKey: ['sites', current.id], queryFn: () => listSites(current.id) })
  const [roomName, setRoomName] = useState('')
  const [siteId, setSiteId] = useState('')
  const [bedNames, setBedNames] = useState<Record<string, string>>({})
  const site = siteId !== '' ? siteId : (sites.data?.[0]?.id ?? '')
  const addRoom = useMutation({
    mutationFn: () => saveRoom(current.id, site, roomName),
    onSuccess: () => {
      setRoomName('')
      onDone('Agregamos la habitación.')
    },
  })
  const addBed = useMutation({
    mutationFn: (roomId: string) => saveBed(current.id, roomId, bedNames[roomId] ?? ''),
    onSuccess: (_d, roomId) => {
      setBedNames({ ...bedNames, [roomId]: '' })
      onDone('Agregamos la cama.')
    },
  })
  const removeBed = useMutation({ mutationFn: (bedId: string) => deactivateBed(current.id, bedId), onSuccess: () => onDone('Dimos de baja la cama.') })
  return (
    <Panel title="Habitaciones y camas">
      <div className="flex flex-col gap-4">
        {[addRoom, addBed, removeBed].map((m, i) => m.isError && <Notice key={i} tone="danger">{m.error.message}</Notice>)}
        <ul className="flex flex-col gap-3">
          {(rooms.data ?? []).map((room) => (
            <li key={room.id} className="border-b border-line pb-3 last:border-b-0">
              <p className="font-semibold">{room.name}</p>
              <p className="flex flex-wrap gap-2 text-[0.84rem]">
                {room.beds.map((b) => (
                  <span key={b.id} className="inline-flex items-center gap-1 rounded-full bg-sunk px-2 py-0.5">
                    {b.name}
                    <button type="button" aria-label={`Dar de baja ${b.name}`} onClick={() => removeBed.mutate(b.id)} className="text-ink-3 hover:text-danger">
                      ×
                    </button>
                  </span>
                ))}
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  aria-label={`Cama nueva en ${room.name}`}
                  value={bedNames[room.id] ?? ''}
                  placeholder="Cama nueva"
                  onChange={(e) => setBedNames({ ...bedNames, [room.id]: e.target.value })}
                  className={`${selectClass} h-9 w-40`}
                />
                <button type="button" disabled={(bedNames[room.id] ?? '').trim() === '' || addBed.isPending} onClick={() => addBed.mutate(room.id)} className={secondaryButtonClass}>
                  Agregar cama
                </button>
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-end gap-2">
          {(sites.data?.length ?? 0) > 1 && (
            <select aria-label="Sede" value={site} onChange={(e) => setSiteId(e.target.value)} className={`${selectClass} h-9 w-48`}>
              {(sites.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <input aria-label="Habitación nueva" value={roomName} placeholder="Habitación nueva" onChange={(e) => setRoomName(e.target.value)} className={`${selectClass} h-9 w-48`} />
          <button type="button" disabled={roomName.trim() === '' || site === '' || addRoom.isPending} onClick={() => addRoom.mutate()} className={secondaryButtonClass}>
            Agregar habitación
          </button>
        </div>
      </div>
    </Panel>
  )
}
