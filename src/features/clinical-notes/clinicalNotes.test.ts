import { describe, expect, it } from 'vitest'
import {
  addendaByNote,
  addendumSchema,
  buildTimeline,
  firstOfTimeline,
  noteSchema,
  pendingNotes,
  shortHash,
  sortNotes,
  timelineDisciplines,
  timelineSize,
} from './clinicalNoteRules'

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

describe('addendaByNote', () => {
  it('agrupa las firmadas de cada evolución en el orden en que se firmaron, y aparta el borrador', () => {
    const addenda = [
      { id: 'b', clinical_note_id: 'n1', signed_at: '2026-12-09T15:00:00Z', created_at: '2026-12-09T14:00:00Z' },
      { id: 'a', clinical_note_id: 'n1', signed_at: '2026-12-08T15:00:00Z', created_at: '2026-12-08T14:00:00Z' },
      { id: 'd', clinical_note_id: 'n1', signed_at: null, created_at: '2026-12-09T16:00:00Z' },
      { id: 'c', clinical_note_id: 'n2', signed_at: '2026-12-07T15:00:00Z', created_at: '2026-12-07T14:00:00Z' },
    ]
    const result = addendaByNote(addenda)
    expect(result.get('n1')?.signed.map((a) => a.id)).toEqual(['a', 'b'])
    expect(result.get('n1')?.draft?.id).toBe('d')
    expect(result.get('n2')?.signed.map((a) => a.id)).toEqual(['c'])
    expect(result.get('n2')?.draft).toBeNull()
    expect(result.get('n3')).toBeUndefined()
  })
})

describe('addendumSchema', () => {
  it('no acepta una adenda vacía', () => {
    const result = addendumSchema.safeParse({ body: '   ' })
    expect(result.success).toBe(false)
    expect(result.error?.issues[0]?.message).toBe('Escribí la adenda antes de guardar.')
  })
})
describe('historia clínica cronológica', () => {
  const note = (id: string, session_date: string, signed_at: string | null, signed_discipline_name: string | null = 'Psicología') => ({
    id,
    session_date,
    signed_at,
    signed_discipline_name,
  })
  const change = (id: string, date: string, changed_at: string) => ({ id, date, changed_at })

  const notes = [
    note('n1', '2027-02-10', '2027-02-10T15:00:00Z'),
    note('n2', '2027-02-12', '2027-02-13T12:00:00Z', 'Psiquiatría'),
    note('borrador', '2027-02-14', null),
    note('n3', '2027-02-10', '2027-02-10T18:00:00Z'),
  ]
  const changes = [change('s1', '2027-02-10', '2027-02-10T16:00:00Z'), change('s2', '2027-02-01', '2027-02-01T12:00:00Z')]

  it('ordena por día, el más nuevo arriba, y dentro del día lo más nuevo primero', () => {
    const days = buildTimeline(notes, changes)
    expect(days.map((d) => d.date)).toEqual(['2027-02-12', '2027-02-10', '2027-02-01'])
    expect(days[1]?.items.map((i) => (i.kind === 'note' ? i.note.id : i.change.id))).toEqual(['n3', 's1', 'n1'])
  })

  it('pone la evolución en el día de la sesión aunque se haya firmado después', () => {
    expect(buildTimeline(notes, [])[0]).toEqual({ date: '2027-02-12', items: [{ kind: 'note', note: notes[1] }] })
  })

  it('deja afuera los borradores', () => {
    const ids = buildTimeline(notes, changes).flatMap((d) => d.items.map((i) => (i.kind === 'note' ? i.note.id : i.change.id)))
    expect(ids).not.toContain('borrador')
    expect(timelineSize(buildTimeline(notes, changes))).toBe(5)
  })

  it('con una disciplina elegida muestra solo sus evoluciones, sin los cambios de estado', () => {
    const days = buildTimeline(notes, changes, 'Psiquiatría')
    expect(days).toEqual([{ date: '2027-02-12', items: [{ kind: 'note', note: notes[1] }] }])
  })

  it('lista las disciplinas de las evoluciones firmadas', () => {
    expect(timelineDisciplines([...notes, note('n4', '2027-02-15', null, 'Nutrición')])).toEqual(['Psicología', 'Psiquiatría'])
  })

  it('recorta a los primeros registros, agrupados por día', () => {
    const first = firstOfTimeline(buildTimeline(notes, changes), 3)
    expect(first.map((d) => [d.date, d.items.length])).toEqual([
      ['2027-02-12', 1],
      ['2027-02-10', 2],
    ])
    expect(timelineSize(firstOfTimeline(buildTimeline(notes, changes), 10))).toBe(5)
  })
})
