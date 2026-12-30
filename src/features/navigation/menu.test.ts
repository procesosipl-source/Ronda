import { describe, expect, it } from 'vitest'
import { bottomBarSections, groupSections, startPath, visibleSections } from './menu'

const allModules = ['coverage', 'groups', 'inpatient', 'medication']
const labels = (roles: string[], modules: string[] = allModules) => visibleSections(roles, modules).map((s) => s.label)

describe('visibleSections', () => {
  it('Dirección ve todo, incluidas Auditoría y Configuración', () => {
    expect(labels(['director'])).toEqual([
      'Inicio',
      'Ronda',
      'Panel de turnos',
      'Agenda',
      'Pacientes',
      'Profesionales',
      'Grupos y talleres',
      'Internación',
      'Medicación',
      'Autorizaciones',
      'Prefacturación',
      'Obras sociales',
      'Prestaciones y tarifario',
      'Métricas',
      'Auditoría',
      'Configuración',
      'Ayuda',
    ])
  })

  it('Recepción no ve Auditoría ni lo clínico; empieza en el Panel de turnos y ve Configuración por los feriados', () => {
    expect(labels(['reception'])).toEqual(['Panel de turnos', 'Agenda', 'Pacientes', 'Profesionales', 'Configuración', 'Ayuda'])
  })

  it('Enfermería ve internación y medicación, pero no la agenda', () => {
    expect(labels(['nursing'])).toEqual(['Inicio', 'Ronda', 'Panel de turnos', 'Pacientes', 'Internación', 'Medicación', 'Ayuda'])
  })

  it('con varios roles, las secciones se suman sin repetirse', () => {
    expect(labels(['reception', 'nursing'])).toEqual([
      'Inicio',
      'Ronda',
      'Panel de turnos',
      'Agenda',
      'Pacientes',
      'Profesionales',
      'Internación',
      'Medicación',
      'Configuración',
      'Ayuda',
    ])
  })

  it('sin roles conocidos no se ve nada', () => {
    expect(labels([])).toEqual([])
    expect(labels(['rol-inventado'])).toEqual([])
  })

  it('sin el módulo de Internación, Dirección no ve Internación', () => {
    const shown = labels(['director'], ['coverage', 'groups'])
    expect(shown).not.toContain('Internación')
    expect(shown).not.toContain('Medicación')
    expect(shown).toContain('Autorizaciones')
  })

  it('las secciones de la Base se ven aunque no haya ningún módulo activo', () => {
    expect(labels(['director'], [])).toEqual([
      'Inicio',
      'Panel de turnos',
      'Agenda',
      'Pacientes',
      'Profesionales',
      'Obras sociales',
      'Métricas',
      'Auditoría',
      'Configuración',
      'Ayuda',
    ])
  })
})

describe('groupSections', () => {
  it('arma los tres bloques en orden, con título solo en Administración', () => {
    const blocks = groupSections(visibleSections(['director'], allModules))
    expect(blocks.map((b) => [b.group, b.title])).toEqual([
      ['daily', null],
      ['admin', 'Administración'],
      ['footer', null],
    ])
  })

  it('no muestra un bloque vacío', () => {
    const blocks = groupSections(visibleSections(['reception'], allModules))
    expect(blocks.map((b) => b.group)).toEqual(['daily', 'footer'])
  })
})

describe('startPath', () => {
  it('cada rol empieza en su pantalla', () => {
    expect(startPath(['reception'])).toBe('/panel')
    expect(startPath(['administration'])).toBe('/panel')
    expect(startPath(['professional'])).toBe('/mi-dia')
    expect(startPath(['director'])).toBe('/')
    expect(startPath(['nursing'])).toBe('/')
  })

  it('con varios roles gana Inicio, después el Panel y después Mi día', () => {
    expect(startPath(['professional', 'director'])).toBe('/')
    expect(startPath(['professional', 'reception'])).toBe('/panel')
  })
})

describe('bottomBarSections', () => {
  const labels = (roles: string[]) => bottomBarSections(roles, []).map((s) => s.shortLabel ?? s.label)

  it('lleva el inicio de la persona, Agenda y Pacientes', () => {
    expect(labels(['professional'])).toEqual(['Mi día', 'Agenda', 'Pacientes'])
    expect(labels(['reception'])).toEqual(['Panel', 'Agenda', 'Pacientes'])
    expect(labels(['nursing'])).toEqual(['Inicio', 'Pacientes'])
  })
})

describe('bottomBarSections con medicación', () => {
  it('Enfermería tiene la ronda en la barra de abajo; Dirección no', () => {
    const labels = (roles: string[]) => bottomBarSections(roles, ['medication']).map((s) => s.shortLabel ?? s.label)
    expect(labels(['nursing'])).toEqual(['Inicio', 'Ronda', 'Pacientes'])
    expect(labels(['director'])).toEqual(['Inicio', 'Agenda', 'Pacientes'])
  })
})

describe('Ronda para los profesionales', () => {
  it('la ven en el menú, pero no en la barra de abajo (solo consultan; registra Enfermería)', () => {
    expect(labels(['professional'])).toContain('Ronda')
    expect(bottomBarSections(['professional'], ['medication']).map((s) => s.shortLabel ?? s.label)).toEqual(['Mi día', 'Agenda', 'Pacientes'])
  })
})
