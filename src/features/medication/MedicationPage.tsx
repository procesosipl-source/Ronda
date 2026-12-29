import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router'
import { FormField } from '../../components/FormField'
import { Notice, primaryButtonClass, tertiaryButtonClass } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { bedMap } from '../inpatient/inpatientApi'
import { isVisibleAdmission } from '../inpatient/inpatientRules'
import { currentInpatientOrders, listMedications, saveMedication } from './medicationApi'
import { medicationLabel, scheduleLabel } from './medicationRules'

/** Medicación (flujo 14, ADR 0026): internados con sus esquemas vigentes y el catálogo de medicamentos. */
export function MedicationPage() {
  const { current } = useInstitution()
  const roles = current.roles.map((r) => r.code)
  const beds = useQuery({ queryKey: ['bed-map', current.id], enabled: current.modules.includes('inpatient'), queryFn: () => bedMap(current.id) })
  const orders = useQuery({ queryKey: ['inpatient-orders', current.id], queryFn: () => currentInpatientOrders(current.id) })
  const inpatients = (beds.data ?? []).flatMap((b) => (isVisibleAdmission(b.admission) ? [{ bed: b, admission: b.admission }] : []))

  return (
    <section className="flex max-w-[1200px] flex-col gap-5">
      <div>
        <h1 className="text-[1.6rem] font-semibold">Medicación</h1>
        <p className="mt-1 text-ink-2">Esquemas vigentes de los internados. Se indican y se cambian desde la ficha de cada paciente.</p>
      </div>
      {orders.isError && <Notice tone="danger">{orders.error.message}</Notice>}
      {beds.isPending || orders.isPending ? (
        <p role="status" className="text-ink-3">
          Cargando…
        </p>
      ) : inpatients.length === 0 ? (
        <p className="text-ink-2">No hay pacientes internados que puedas ver.</p>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {inpatients.map(({ bed, admission }) => {
            const mine = (orders.data ?? [])
              .filter((o) => o.patient_id === admission.patientId)
              .sort((a, b) => Number(a.is_prn) - Number(b.is_prn) || a.medication.name.localeCompare(b.medication.name, 'es'))
            return (
              <Panel
                key={admission.id}
                title={`${admission.patientName} · ${bed.roomName} · ${bed.bedName}`}
                action={
                  <Link to={`/pacientes/${admission.patientId}`} className={tertiaryButtonClass}>
                    Ver ficha
                  </Link>
                }
              >
                {mine.length === 0 ? (
                  <p className="text-ink-2">Sin medicación indicada.</p>
                ) : (
                  <ul className="flex flex-col gap-1.5">
                    {mine.map((o) => (
                      <li key={o.id}>
                        <strong className="font-semibold">{medicationLabel({ medicationName: o.medication.name, presentation: o.medication.presentation })}</strong> · {o.dose} ·{' '}
                        {o.medication_route.code} ·{' '}
                        <span className="text-ink-2">
                          {scheduleLabel({ isPrn: o.is_prn, prnIndication: o.prn_indication, times: o.times.map((t) => t.time_of_day.slice(0, 5)).sort() })}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Panel>
            )
          })}
        </div>
      )}
      {roles.some((r) => r === 'director' || r === 'professional') && <CatalogPanel />}
    </section>
  )
}

function CatalogPanel() {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const medications = useQuery({ queryKey: ['medications', current.id], queryFn: () => listMedications(current.id) })
  const [name, setName] = useState('')
  const [presentation, setPresentation] = useState('')
  const mutation = useMutation({
    mutationFn: () => saveMedication(current.id, name, presentation),
    onSuccess: () => {
      setName('')
      setPresentation('')
      void queryClient.invalidateQueries({ queryKey: ['medications', current.id] })
    },
  })
  return (
    <Panel title="Catálogo de medicamentos">
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim() !== '') mutation.mutate()
        }}
      >
        <div className="flex-1">
          <FormField id="medName" label="Medicamento" inputProps={{ value: name, placeholder: 'Sertralina', onChange: (e) => setName(e.target.value) }} />
        </div>
        <div className="flex-1">
          <FormField id="medPresentation" label="Presentación (opcional)" inputProps={{ value: presentation, placeholder: '50 mg', onChange: (e) => setPresentation(e.target.value) }} />
        </div>
        <button type="submit" disabled={name.trim() === '' || mutation.isPending} className={`${primaryButtonClass} shrink-0 px-5`}>
          Agregar
        </button>
      </form>
      {mutation.isError && (
        <div className="mt-3">
          <Notice tone="danger">{mutation.error.message}</Notice>
        </div>
      )}
      <ul className="mt-4 grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
        {(medications.data ?? []).map((m) => (
          <li key={m.id}>
            {m.name}
            {m.presentation !== null && <span className="text-ink-3"> {m.presentation}</span>}
          </li>
        ))}
      </ul>
      {medications.data?.length === 0 && <p className="mt-2 text-ink-2">Todavía no hay medicamentos cargados.</p>}
    </Panel>
  )
}
