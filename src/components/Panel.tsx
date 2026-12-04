import type { ReactNode } from 'react'

/** Clases compartidas de las fichas (docs/diseno.md, "Componentes"). */
export const selectClass = 'h-11 w-full rounded-control border border-line bg-surface px-3 text-ink'
export const secondaryButtonClass = 'h-9 rounded-control border border-line bg-surface px-3 text-[0.88rem] font-semibold text-ink hover:bg-sunk'

/**
 * Panel editable: título y, a la derecha, el botón secundario Editar (abre un modal) o la acción del panel.
 * Un panel, un modal (docs/diseno.md, "Panel editable").
 */
export function Panel({ title, onEdit, action, children }: { title: string; onEdit?: (() => void) | undefined; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface shadow-card">
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
        <h2 className="text-[1.05rem] font-semibold">{title}</h2>
        {onEdit !== undefined && (
          <button type="button" onClick={onEdit} className={secondaryButtonClass}>
            Editar
          </button>
        )}
        {action}
      </header>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  )
}

/** Un dato con su etiqueta, dentro de un <dl>. */
export function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[0.8rem] text-ink-3">{label}</dt>
      <dd className="mt-0.5 break-words">{children}</dd>
    </div>
  )
}
