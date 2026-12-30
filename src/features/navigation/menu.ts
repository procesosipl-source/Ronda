/**
 * Qué secciones del menú ve cada persona (tabla acordada en la semana 4).
 *
 * Esto solo REFLEJA permisos para armar el menú (regla 3 de CLAUDE.md): ocultar una
 * sección no protege nada. Lo que cada persona puede leer o escribir lo decide RLS en la base,
 * y los módulos apagados los rechaza la base con module_enabled() (ADR 0003).
 */
import type { IconName } from './icons'

export const roleCodes = ['director', 'coordinator', 'administration', 'reception', 'professional', 'nursing'] as const

export type RoleCode = (typeof roleCodes)[number]

export function isRoleCode(value: string): value is RoleCode {
  return (roleCodes as readonly string[]).includes(value)
}

/** Bloques del menú (docs/diseno.md): uso diario sin título, Administración con título, y al pie. */
export type MenuGroup = 'daily' | 'admin' | 'footer'

export const menuGroupTitles: Record<MenuGroup, string | null> = {
  daily: null,
  admin: 'Administración',
  footer: null,
}

export interface MenuSection {
  key: string
  label: string
  icon: IconName
  group: MenuGroup
  /** Roles que la ven. `'all'` = cualquier rol. */
  roles: readonly RoleCode[] | 'all'
  /** Módulo que la institución tiene que tener activo. Sin módulo = parte de la Base. */
  module?: string
  /** Dirección de la pantalla, si ya está construida. */
  path?: string
  /** Cuándo llega, si todavía no está construida. Se muestra al tocar la etiqueta "Próximamente". */
  arrives?: string
  /** Nombre corto para la barra de abajo del celular, si el largo no entra. */
  shortLabel?: string
}

const everyone: readonly RoleCode[] = roleCodes

/**
 * Con qué pantalla empieza cada persona (decidido el 04/12/2026, ADR 0011 y 0012):
 * Dirección, Coordinación y Enfermería en Inicio; Recepción y Administración en el Panel de turnos;
 * Profesional en Mi día. Con varios roles gana el primero de esa lista.
 */
export const homeRoles: readonly RoleCode[] = ['director', 'coordinator', 'nursing']

export function startPath(roles: readonly string[]): '/' | '/panel' | '/mi-dia' {
  if (roles.some((r) => (homeRoles as readonly string[]).includes(r))) return '/'
  if (roles.some((r) => r === 'reception' || r === 'administration')) return '/panel'
  if (roles.includes('professional')) return '/mi-dia'
  return '/'
}

export const menuSections: readonly MenuSection[] = [
  { key: 'home', label: 'Inicio', icon: 'home', group: 'daily', roles: homeRoles, path: '/' },
  { key: 'my-day', label: 'Mi día', icon: 'home', group: 'daily', roles: ['professional'], path: '/mi-dia' },
  { key: 'round', label: 'Ronda', icon: 'pill', group: 'daily', roles: ['director', 'nursing', 'professional'], module: 'medication', path: '/ronda' },
  { key: 'day-panel', label: 'Panel de turnos', icon: 'clipboard', group: 'daily', roles: everyone, path: '/panel', shortLabel: 'Panel' },
  { key: 'schedule', label: 'Agenda', icon: 'calendar', group: 'daily', roles: ['director', 'coordinator', 'administration', 'reception', 'professional'], path: '/agenda' },
  { key: 'patients', label: 'Pacientes', icon: 'user', group: 'daily', roles: everyone, path: '/pacientes' },
  { key: 'professionals', label: 'Profesionales', icon: 'stethoscope', group: 'daily', roles: ['director', 'coordinator', 'administration', 'reception'], path: '/profesionales' },
  { key: 'groups', label: 'Grupos y talleres', icon: 'users', group: 'admin', roles: ['director', 'coordinator', 'administration', 'professional'], module: 'groups', path: '/grupos' },
  { key: 'admissions', label: 'Internación', icon: 'bed', group: 'admin', roles: ['director', 'coordinator', 'administration', 'professional', 'nursing'], module: 'inpatient', path: '/internacion' },
  { key: 'medication', label: 'Medicación', icon: 'pill', group: 'admin', roles: ['director', 'coordinator', 'professional', 'nursing'], module: 'medication', path: '/medicacion' },
  { key: 'authorizations', label: 'Autorizaciones', icon: 'fileCheck', group: 'admin', roles: ['director', 'administration'], module: 'coverage', path: '/autorizaciones' },
  { key: 'billing', label: 'Prefacturación', icon: 'receipt', group: 'admin', roles: ['director', 'administration'], module: 'coverage', path: '/prefacturacion' },
  { key: 'payers', label: 'Obras sociales', icon: 'idCard', group: 'admin', roles: ['director', 'administration'], path: '/obras-sociales' },
  { key: 'services', label: 'Prestaciones y tarifario', icon: 'receipt', group: 'admin', roles: ['director', 'administration'], module: 'coverage', path: '/prestaciones', shortLabel: 'Tarifario' },
  { key: 'metrics', label: 'Métricas', icon: 'chart', group: 'admin', roles: ['director', 'coordinator', 'administration'], arrives: 'Llega con los indicadores, más adelante.' },
  { key: 'audit', label: 'Auditoría', icon: 'shield', group: 'admin', roles: ['director'], path: '/auditoria' },
  { key: 'settings', label: 'Configuración', icon: 'settings', group: 'footer', roles: ['director', 'coordinator', 'administration', 'reception'], path: '/configuracion' },
  { key: 'help', label: 'Ayuda', icon: 'help', group: 'footer', roles: 'all', arrives: 'Llega más adelante.' },
]

/**
 * Secciones que ve una persona: las de sus roles (con varios roles, se suman) y solo las
 * de los módulos activos en su institución.
 */
export function visibleSections(roles: readonly string[], activeModules: readonly string[]): MenuSection[] {
  const known = roles.filter(isRoleCode)
  if (known.length === 0) return []
  return menuSections.filter(
    (section) =>
      (section.roles === 'all' || section.roles.some((role) => known.includes(role))) &&
      (section.module === undefined || activeModules.includes(section.module)),
  )
}

/** Las secciones agrupadas en sus bloques, en orden y sin bloques vacíos. */
export function groupSections(sections: readonly MenuSection[]): { group: MenuGroup; title: string | null; sections: MenuSection[] }[] {
  return (['daily', 'admin', 'footer'] as const)
    .map((group) => ({ group, title: menuGroupTitles[group], sections: sections.filter((s) => s.group === group) }))
    .filter((block) => block.sections.length > 0)
}

/**
 * Barra de abajo del celular (docs/pantallas/panel-del-dia.md): la pantalla de inicio de la persona,
 * Agenda y Pacientes si los ve. El resto del menú va en "Más".
 */
export function bottomBarSections(roles: readonly string[], activeModules: readonly string[]): MenuSection[] {
  const visible = visibleSections(roles, activeModules)
  const start = visible.find((s) => s.path === startPath(roles))
  // Enfermería tiene la ronda a mano (flujo 15: se usa desde el celular).
  const keys = roles.includes('nursing') ? ['round', 'schedule', 'patients'] : ['schedule', 'patients']
  const rest = keys.map((key) => visible.find((s) => s.key === key))
  return [start, ...rest].filter((s): s is MenuSection => s !== undefined)
}
