import { describe, expect, it } from 'vitest'
import { noteSchema, pendingNotes, shortHash, sortNotes } from './clinicalNoteRules'

describe('pendingNotes', () => {
  const attended = [{ id: 'a1' }, { id: 'a2' }, { id: 'a3' }]

  it('marca los turnos sin evolución y los que quedaron en borrador', () => {
    const notes = [
      { id: 'n1', appointment_id: 'a1', signed_at: '2026-12-08T13:00:00Z', created_by: 'u' },
      { id: 'n2', appointment_id: 'a2', signed_at: null, created_by: 'u' },
    ]
    expect(pendingNotes(attended, notes)).toEqual([
      { appointment: { id: 'a2' }, state: 'draft', noteId: 'n2' },
      { appointment: { id: 'a3' }, state: 'missing', noteId: null },
    ])
  })

  it('sin turnos atendidos no falta nada', () => {
    expect(pendingNotes([], [])).toEqual([])
  })
})

describe('sortNotes', () => {
  it('pone los borradores arriba y después las firmadas de la más nueva a la más vieja', () => {
    const notes = [
      { id: 'viejo', signed_at: 'x', session_date: '2026-11-01', created_at: '2026-11-01T10:00:00Z' },
      { id: 'nuevo', signed_at: 'x', session_date: '2026-12-01', created_at: '2026-12-01T10:00:00Z' },
      { id: 'borrador', signed_at: null, session_date: '2026-10-01', created_at: '2026-10-01T10:00:00Z' },
    ]
    expect(sortNotes(notes).map((n) => n.id)).toEqual(['borrador', 'nuevo', 'viejo'])
  })
})

describe('noteSchema', () => {
  it('no acepta una evolución vacía o con solo espacios', () => {
    expect(noteSchema.safeParse({ body: '   ' }).success).toBe(false)
    expect(noteSchema.safeParse({ body: 'Paciente tranquila.' }).success).toBe(true)
  })
})

describe('shortHash', () => {
  it('muestra las primeras 12 letras de la huella', () => {
    expect(shortHash('b221d9dbb083a7f33428d7c2a3c3198a')).toBe('b221d9dbb083')
    expect(shortHash(null)).toBe('')
  })
})
