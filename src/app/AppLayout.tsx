import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { useAuth } from '../features/auth/authContext'
import { useInstitution } from '../features/institutions/institutionContext'
import { signOut } from '../features/institutions/signOut'
import { Icon } from '../features/navigation/icons'
import { bottomBarSections, groupSections, visibleSections, type MenuSection } from '../features/navigation/menu'
import { supabase } from '../lib/supabase'

/**
 * Estructura de la aplicación (docs/diseno.md, "Estructura de la aplicación").
 * Escritorio: menú lateral blanco en tres bloques. Celular (menos de 900 px): encabezado chico arriba,
 * barra fija abajo con el inicio de la persona, Agenda, Pacientes y "Más" (ADR 0012).
 */
export function AppLayout() {
  const { current } = useInstitution()
  const roles = current.roles.map((role) => role.code)
  const blocks = groupSections(visibleSections(roles, current.modules))
  const location = useLocation()
  // "Más" queda abierto solo en la pantalla donde se abrió: al navegar, se cierra solo.
  const [moreOpenAt, setMoreOpenAt] = useState<string | null>(null)
  const moreOpen = moreOpenAt === location.pathname
  const setMoreOpen = (open: boolean) => setMoreOpenAt(open ? location.pathname : null)

  return (
    <div className="min-h-screen desk:flex">
      <aside className="hidden desk:sticky desk:top-0 desk:flex desk:h-screen desk:w-[240px] desk:shrink-0 desk:flex-col desk:border-r desk:border-line desk:bg-surface">
        <div className="px-5 pt-5 pb-4">
          <img src="/brand/ronda-logotipo.svg" alt="Ronda" className="h-[26px]" />
          <p className="mt-3 truncate text-[0.84rem] font-semibold text-ink-2">{current.name}</p>
        </div>
        <MenuBlocks blocks={blocks} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line bg-surface px-4 py-2.5 desk:hidden">
          <img src="/brand/ronda-simbolo.svg" alt="Ronda" className="size-7" />
          <p className="truncate text-[0.88rem] font-semibold text-ink-2">{current.name}</p>
        </header>
        <div className="max-desk:hidden">
          <TopBar />
        </div>
        <main className="mx-auto w-full max-w-[1180px] flex-1 px-4 py-5 pb-28 desk:px-7 desk:py-6">
          <Outlet />
        </main>
      </div>

      <BottomBar sections={bottomBarSections(roles, current.modules)} moreOpen={moreOpen} onMore={() => setMoreOpen(!moreOpen)} />
      {moreOpen && (
        <div className="fixed inset-0 z-30 desk:hidden" role="dialog" aria-modal="true" aria-label="Más">
          <button type="button" aria-label="Cerrar" onClick={() => setMoreOpen(false)} className="absolute inset-0 bg-ink/40" />
          <div className="absolute inset-x-0 bottom-[68px] max-h-[75vh] overflow-y-auto rounded-t-modal bg-surface pt-2 shadow-card">
            <TopBar />
            <MenuBlocks blocks={blocks} />
          </div>
        </div>
      )}
    </div>
  )
}

/** Barra fija abajo, solo en el celular. Áreas táctiles de 44 px o más (docs/diseno.md). */
function BottomBar({ sections, moreOpen, onMore }: { sections: MenuSection[]; moreOpen: boolean; onMore: () => void }) {
  return (
    <nav aria-label="Accesos rápidos" className="fixed inset-x-0 bottom-0 z-40 grid h-[68px] grid-cols-4 border-t border-line bg-surface desk:hidden">
      {sections.map((section) => (
        <NavLink
          key={section.key}
          to={section.path ?? '/'}
          end={section.path === '/'}
          className={({ isActive }) =>
            `flex flex-col items-center justify-center gap-1 text-[0.76rem] ${isActive && !moreOpen ? 'font-semibold text-primary' : 'text-ink-2'}`
          }
        >
          <Icon name={section.icon} />
          {section.shortLabel ?? section.label}
        </NavLink>
      ))}
      <button type="button" onClick={onMore} aria-expanded={moreOpen} className={`col-start-4 flex flex-col items-center justify-center gap-1 text-[0.76rem] ${moreOpen ? 'font-semibold text-primary' : 'text-ink-2'}`}>
        <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        Más
      </button>
    </nav>
  )
}

function MenuBlocks({ blocks }: { blocks: ReturnType<typeof groupSections> }) {
  return (
        <nav aria-label="Menú principal" className="flex flex-1 flex-col overflow-y-auto px-3 pt-0 pb-4">
          {blocks.map((block) => (
            <div key={block.group} className={`${block.group === 'footer' ? 'mt-auto border-t border-line pt-3' : ''} ${block.group === 'admin' ? 'mt-4' : ''}`}>
              {block.title !== null && (
                <p className="px-3 pb-1 text-[11px] font-semibold tracking-[.04em] text-ink-3 uppercase">{block.title}</p>
              )}
              <ul className="flex flex-col gap-0.5">
                {block.sections.map((section) => (
                  <li key={section.key}>
                    <MenuItem section={section} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
  )
}

const itemBase = 'flex min-h-11 items-center gap-2.5 rounded-control border-l-[3px] px-3 text-[0.92rem] desk:min-h-10'

function MenuItem({ section }: { section: MenuSection }) {
  const [showArrival, setShowArrival] = useState(false)

  // El aviso se cierra solo a los 5 segundos.
  useEffect(() => {
    if (!showArrival) return
    const timer = setTimeout(() => setShowArrival(false), 5000)
    return () => clearTimeout(timer)
  }, [showArrival])

  if (section.path !== undefined) {
    return (
      <NavLink
        to={section.path}
        end={section.path === '/'}
        className={({ isActive }) =>
          `${itemBase} ${
            isActive ? 'border-brand bg-primary-soft font-semibold text-primary' : 'border-transparent text-ink-2 hover:bg-sunk'
          }`
        }
      >
        <Icon name={section.icon} />
        {section.label}
      </NavLink>
    )
  }

  // Sección que todavía no existe: etiqueta "Próximamente" y, al tocarla, cuándo llega.
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setShowArrival((open) => !open)}
        aria-expanded={showArrival}
        className={`${itemBase} w-full border-transparent text-left text-ink-3 hover:bg-sunk`}
      >
        <Icon name={section.icon} />
        {/* La etiqueta va debajo del nombre: al lado no entra en los 240 px del menú. */}
        <span className="flex-1 py-1.5">
          <span className="block leading-tight">{section.label}</span>
          <span className="mt-1 inline-block rounded-full border border-dashed border-line bg-sunk px-2 py-px text-[0.68rem]">Próximamente</span>
        </span>
      </button>
      {showArrival && (
        <p role="status" className="px-4 pb-2 text-[0.78rem] text-ink-3">
          <span className="font-semibold">{section.label}: próximamente.</span> {section.arrives}
        </p>
      )}
    </div>
  )
}

function TopBar() {
  const auth = useAuth()
  const { current, all, switchTo } = useInstitution()
  const [signingOut, setSigningOut] = useState(false)
  const userId = auth.status === 'signedIn' ? auth.session.user.id : null

  const profile = useQuery({
    queryKey: ['my-profile', userId],
    enabled: userId !== null,
    queryFn: async () => {
      const { data, error } = await supabase.from('user_profile').select('full_name').eq('id', userId ?? '').single()
      if (error !== null) throw error
      return data
    },
  })

  const onSignOut = async () => {
    setSigningOut(true)
    await signOut(current.id)
  }

  return (
    <header className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5 desk:px-7 desk:py-3">
      {all.length > 1 && (
        <label className="mr-auto flex items-center gap-2 text-[0.84rem] text-ink-3 desk:mr-0">
          <span className="hidden sm:inline">Institución</span>
          <select
            value={current.id}
            onChange={(event) => void switchTo(event.target.value)}
            aria-label="Institución"
            className="h-9 max-w-[200px] rounded-control border border-line bg-surface px-2 text-[0.88rem] text-ink"
          >
            {all.map((institution) => (
              <option key={institution.id} value={institution.id}>
                {institution.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="text-right leading-tight">
        <p className="text-[0.9rem] font-semibold">{profile.data?.full_name ?? ' '}</p>
        <p className="text-[0.78rem] text-ink-3">{current.roles.map((role) => role.name).join(' · ')}</p>
      </div>
      <button
        type="button"
        onClick={() => void onSignOut()}
        disabled={signingOut}
        className="h-9 rounded-control border border-line bg-surface px-3 text-[0.88rem] font-semibold text-ink hover:bg-sunk disabled:cursor-wait"
      >
        {signingOut ? 'Saliendo…' : 'Salir'}
      </button>
    </header>
  )
}
