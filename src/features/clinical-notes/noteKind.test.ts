import { describe, expect, it } from 'vitest'
import { noteKindLabel } from './clinicalNoteRules'

describe('noteKindLabel', () => {
  it('nombra cada tipo de registro de la HC', () => {
    expect(noteKindLabel({ group_session_id: 'g', appointment_id: null })).toBe('Encuentro grupal')
    expect(noteKindLabel({ group_session_id: null, appointment_id: null, professional: { discipline: { code: 'nursing' } } })).toBe('Control de enfermería')
    expect(noteKindLabel({ group_session_id: null, appointment_id: null, professional: { discipline: { code: 'psychology' } } })).toBe('Registro sin turno')
    expect(noteKindLabel({ group_session_id: null, appointment_id: 'a' })).toBe('Sesión')
  })
})
