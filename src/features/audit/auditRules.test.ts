import { describe, expect, it } from 'vitest'
import { detailText } from './auditRules'

describe('detailText', () => {
  it('muestra el paciente y el motivo', () => {
    expect(detailText({ reason: 'Intentó ver la historia clínica sin permiso' }, 'Paz Ficticio')).toBe(
      'Paciente: Paz Ficticio · Intentó ver la historia clínica sin permiso',
    )
  })
  it('sin paciente, solo el motivo', () => {
    expect(detailText({ reason: 'Intentó ingresar sin una membresía activa' }, null)).toBe('Intentó ingresar sin una membresía activa')
  })
  it('aclara cuando vio solo las evoluciones que firmó', () => {
    expect(detailText({ access: 'own_notes' }, 'Paz Ficticio')).toBe('Paciente: Paz Ficticio · Vio solo las evoluciones que firmó')
  })
  it('ignora lo demás', () => {
    expect(detailText({ access: 'full' }, 'Paz Ficticio')).toBe('Paciente: Paz Ficticio')
    expect(detailText(null, null)).toBe('')
  })
})
