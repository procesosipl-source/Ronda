import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Notice, primaryButtonClass } from '../../components/Notice'
import { Panel } from '../../components/Panel'
import { useInstitution } from '../institutions/institutionContext'
import { listVitalRanges, saveVitalRange } from './nursingApi'
import { isError, parseVital, vitalLabels, vitalUnits, type VitalSign } from './nursingRules'

const order: VitalSign[] = ['systolic', 'diastolic', 'temperature', 'heart_rate', 'spo2']

/** Configuración → Rangos de alerta de los signos vitales (flujo 16: son de cada institución). Solo Dirección. */
export function VitalRangesPanel({ onDone }: { onDone: (message: string) => void }) {
  const { current } = useInstitution()
  const ranges = useQuery({ queryKey: ['vital-ranges', current.id], enabled: current.modules.includes('medication'), queryFn: () => listVitalRanges(current.id) })
  if (!current.modules.includes('medication') || ranges.data === undefined) return null
  return (
    <Panel title="Rangos de alerta de enfermería">
      <p className="mb-3 text-[0.9rem] text-ink-2">Un control con un valor fuera de estos rangos se marca y se avisa a la guardia. Dejá un límite vacío si no aplica.</p>
      <ul className="flex flex-col gap-3">
        {order.map((sign) => {
          const r = ranges.data.find((x) => x.sign === sign)
          return r === undefined ? null : <RangeRow key={`${sign}-${r.min_value}-${r.max_value}`} sign={sign} min={r.min_value} max={r.max_value} onDone={onDone} />
        })}
      </ul>
    </Panel>
  )
}

function RangeRow({ sign, min, max, onDone }: { sign: VitalSign; min: number | null; max: number | null; onDone: (m: string) => void }) {
  const { current } = useInstitution()
  const queryClient = useQueryClient()
  const [minText, setMinText] = useState(min === null ? '' : String(min).replace('.', ','))
  const [maxText, setMaxText] = useState(max === null ? '' : String(max).replace('.', ','))
  const pMin = parseVital(minText, 0, 300, false)
  const pMax = parseVital(maxText, 0, 300, false)
  const changed = minText !== (min === null ? '' : String(min).replace('.', ',')) || maxText !== (max === null ? '' : String(max).replace('.', ','))
  const invalid = isError(pMin) || isError(pMax) || (pMin === null && pMax === null) || (typeof pMin === 'number' && typeof pMax === 'number' && pMin >= pMax)
  const mutation = useMutation({
    mutationFn: () => saveVitalRange(current.id, sign, typeof pMin === 'number' ? pMin : null, typeof pMax === 'number' ? pMax : null),
    onSuccess: () => {
      onDone(`Guardaste el rango de ${vitalLabels[sign].toLowerCase()}.`)
      void queryClient.invalidateQueries({ queryKey: ['vital-ranges', current.id] })
    },
  })
  const inputClass = 'h-11 w-24 rounded-control border border-line bg-surface px-3 text-ink'
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="w-44 font-semibold">
        {vitalLabels[sign]} <span className="font-normal text-ink-3">({vitalUnits[sign]})</span>
      </span>
      <input aria-label={`${vitalLabels[sign]}: mínimo`} value={minText} inputMode="decimal" placeholder="Mín." onChange={(e) => setMinText(e.target.value)} className={inputClass} />
      <span className="text-ink-3">a</span>
      <input aria-label={`${vitalLabels[sign]}: máximo`} value={maxText} inputMode="decimal" placeholder="Máx." onChange={(e) => setMaxText(e.target.value)} className={inputClass} />
      {changed && (
        <button type="button" disabled={invalid || mutation.isPending} onClick={() => mutation.mutate()} className={`${primaryButtonClass} px-4`}>
          Guardar
        </button>
      )}
      {mutation.isError && <Notice tone="danger">{mutation.error.message}</Notice>}
    </li>
  )
}
