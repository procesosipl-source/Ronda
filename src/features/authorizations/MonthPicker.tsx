import { canGoBack, canGoForward, monthLabel, shiftMonth } from './periodRules'

/** Selector ‹ Diciembre 2026 › compartido por Autorizaciones y Prefacturación. */
export function MonthPicker({ period, today, onChange }: { period: string; today: string; onChange: (period: string) => void }) {
  const button = 'inline-flex h-9 w-9 items-center justify-center rounded-control border border-line bg-surface text-[1.1rem] font-semibold hover:bg-sunk disabled:opacity-40'
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Mes">
      <button type="button" aria-label="Mes anterior" disabled={!canGoBack(period, today)} onClick={() => onChange(shiftMonth(period, -1))} className={button}>
        ‹
      </button>
      <span className="min-w-[9.5rem] text-center font-semibold" aria-live="polite">
        {monthLabel(period)}
      </span>
      <button type="button" aria-label="Mes siguiente" disabled={!canGoForward(period, today)} onClick={() => onChange(shiftMonth(period, 1))} className={button}>
        ›
      </button>
    </div>
  )
}
