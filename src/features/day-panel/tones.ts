import type { Tone } from './dayPanelRules'

/** Colores de las etiquetas de estado (docs/diseno.md: el color acompaña al texto, nunca lo reemplaza). */
export const toneClasses: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  brand: 'bg-primary-soft text-primary',
  neutral: 'bg-sunk text-ink-2',
}
