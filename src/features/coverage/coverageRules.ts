/** Reglas de cobertura (flujo 17, ADR 0021): textos y armado de pantalla. La decisión la toma la base. */

export const modalities = ['any', 'outpatient', 'inpatient'] as const
export const modalityLabels: Record<string, string> = { any: 'Cualquiera', outpatient: 'Ambulatorio', inpatient: 'Internación' }

export const payerOperators = ['any', 'equals', 'not_equals'] as const
export const payerOperatorLabels: Record<string, string> = { any: 'Cualquiera', equals: 'Es', not_equals: 'No es' }

/** Editan las reglas: Dirección. Cargan excepciones: Dirección y Administración (flujo 17). */
export const ruleEditorRoles = ['director']
export const exceptionRoles = ['director', 'administration']

export interface RuleView {
  payer_operator: string
  payer: { name: string } | null
  modality: string
  min_weekly_frequency: number | null
  result_kind: string
  service: { name: string } | null
  statuses: { status: { name: string } | null }[]
}

/** Las condiciones de una regla en una línea: "Obra social es PAMI · En tratamiento · 2 o más por semana". */
export function ruleConditions(rule: RuleView): string {
  const parts: string[] = []
  if (rule.payer_operator !== 'any') parts.push(`Obra social ${rule.payer_operator === 'equals' ? 'es' : 'no es'} ${rule.payer?.name ?? '—'}`)
  const statuses = rule.statuses.map((s) => s.status?.name).filter((n): n is string => n !== undefined)
  if (statuses.length > 0) parts.push(`Estado: ${statuses.join(' o ')}`)
  if (rule.modality !== 'any') parts.push(modalityLabels[rule.modality] ?? rule.modality)
  if (rule.min_weekly_frequency !== null) parts.push(`${rule.min_weekly_frequency} o más por semana`)
  return parts.length === 0 ? 'Todos los pacientes' : parts.join(' · ')
}

export function ruleResult(rule: RuleView): string {
  return rule.result_kind === 'service' ? (rule.service?.name ?? '—') : 'La prestación del estado del paciente'
}

export interface ServiceResolution {
  source: 'exception' | 'rule' | 'undefined'
  serviceName: string | null
  rulePosition: number | null
  ruleServiceName: string | null
}

/** Cómo se explica lo que corresponde: la regla que coincidió, la excepción o "No definido". */
export function resolutionExplanation(r: ServiceResolution): string {
  if (r.source === 'exception') {
    return r.ruleServiceName !== null
      ? `Por las reglas le correspondería ${r.ruleServiceName}${r.rulePosition !== null ? ` (regla ${r.rulePosition})` : ''}.`
      : 'Por las reglas daría No definido.'
  }
  if (r.source === 'rule') return `Por la regla ${r.rulePosition ?? ''}.`
  return 'Ninguna regla coincide. Hay que resolverlo antes de cerrar el período: con una regla nueva o una excepción.'
}
