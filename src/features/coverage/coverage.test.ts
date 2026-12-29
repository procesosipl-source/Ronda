import { describe, expect, it } from 'vitest'
import { resolutionExplanation, ruleConditions, ruleResult, type RuleView } from './coverageRules'

const base: RuleView = {
  payer_operator: 'any',
  payer: null,
  modality: 'any',
  min_weekly_frequency: null,
  result_kind: 'service',
  service: { name: 'Consulta' },
  statuses: [],
}

describe('reglas de cobertura', () => {
  it('una regla sin condiciones vale para todos', () => {
    expect(ruleConditions(base)).toBe('Todos los pacientes')
    expect(ruleResult(base)).toBe('Consulta')
  })

  it('lee las condiciones en una línea', () => {
    const rule: RuleView = {
      ...base,
      payer_operator: 'not_equals',
      payer: { name: 'PAMI' },
      statuses: [{ status: { name: 'Admisión' } }, { status: { name: 'En tratamiento' } }],
      modality: 'outpatient',
      min_weekly_frequency: 2,
    }
    expect(ruleConditions(rule)).toBe('Obra social no es PAMI · Estado: Admisión o En tratamiento · Ambulatorio · 2 o más por semana')
  })

  it('el resultado puede ser la prestación del estado', () => {
    expect(ruleResult({ ...base, result_kind: 'patient_status', service: null })).toBe('La prestación del estado del paciente')
  })

  it('explica de dónde sale la prestación', () => {
    expect(resolutionExplanation({ source: 'rule', serviceName: 'Consulta', rulePosition: 3, ruleServiceName: 'Consulta' })).toBe('Por la regla 3.')
    expect(resolutionExplanation({ source: 'exception', serviceName: 'Módulo', rulePosition: 1, ruleServiceName: 'Consulta' })).toBe(
      'Por las reglas le correspondería Consulta (regla 1).',
    )
    expect(resolutionExplanation({ source: 'exception', serviceName: 'Módulo', rulePosition: null, ruleServiceName: null })).toBe('Por las reglas daría No definido.')
    expect(resolutionExplanation({ source: 'undefined', serviceName: null, rulePosition: null, ruleServiceName: null })).toContain('antes de cerrar el período')
  })
})
