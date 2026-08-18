'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { NavGroup } from '@/core/navigation'
import { iconFor } from './icons'
import { Logo, Wordmark } from './logo'
import { STORAGE_PREFIX } from '@/core/config/app'
import { cn } from './cn'

/**
 * Sidebar: 224px, colapsable a 52px, con el estado persistido.
 *
 * El ítem activo lleva fondo sutil **y** una barra de 2px del color de acento a
 * la izquierda. Ese detalle es lo que hace que se lea de un vistazo sin teñir
 * media pantalla de violeta.
 */

const STORAGE_KEY = `${STORAGE_PREFIX}.sidebar.collapsed`

type SidebarProps = {
  groups: readonly NavGroup[]
  counts?: Partial<Record<string, number>>
  tenantName: string
}

export function Sidebar({ groups, counts, tenantName }: SidebarProps) {
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [ready, setReady] = useState(false)

  // Se lee después del montaje para no romper la hidratación; hasta entonces se
  // renderiza expandido, que es el estado por defecto.
  useEffect(() => {
    setCollapsed(window.localStorage.getItem(STORAGE_KEY) === '1')
    setReady(true)
  }, [])

  function toggle() {
    setCollapsed((previous) => {
      const next = !previous
      window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
      return next
    })
  }

  return (
    <aside
      data-collapsed={collapsed || undefined}
      className={cn(
        'flex shrink-0 flex-col border-r border-border bg-surface-sunken',
        'transition-[width] duration-[var(--duration)] ease-[var(--ease)]',
        collapsed ? 'w-[52px]' : 'w-[224px]',
        !ready && 'invisible',
      )}
    >
      <div className={cn('flex h-12 items-center border-b border-border', collapsed ? 'justify-center' : 'px-3')}>
        {collapsed ? <Logo size={18} className="text-accent-600" /> : <Wordmark />}
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Navegación principal">
        {groups.map((group, index) => (
          <div key={group.id} className={cn(index > 0 && 'mt-5')}>
            {group.label && !collapsed ? <p className="label-caps px-2 pb-1.5">{group.label}</p> : null}

            <ul className="grid gap-px">
              {group.items.map((item) => {
                const active =
                  item.matchNested === false ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`)
                const count = item.badge ? counts?.[item.badge] : undefined
                const Icon = iconFor(item.icon)

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'relative flex h-8 items-center gap-2.5 rounded-[var(--radius-md)] px-2 text-sm',
                        'transition-colors duration-[var(--duration)] ease-[var(--ease)]',
                        collapsed && 'justify-center px-0',
                        active
                          ? 'bg-surface-active font-medium text-fg'
                          : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
                      )}
                    >
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 bottom-1.5 -left-2 w-0.5 rounded-full bg-accent-600"
                        />
                      ) : null}

                      <Icon size={16} strokeWidth={1.5} className="shrink-0" />

                      {collapsed ? null : (
                        <>
                          <span className="truncate">{item.label}</span>
                          {count ? (
                            <span className="ml-auto text-xs text-fg-subtle tabular" data-numeric>
                              {count}
                            </span>
                          ) : null}
                        </>
                      )}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-2">
        {collapsed ? null : <p className="truncate px-2 pb-1.5 text-xs text-fg-subtle">{tenantName}</p>}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? 'Expandir el menú' : 'Colapsar el menú'}
          className={cn(
            'flex h-7 w-full items-center gap-2 rounded-[var(--radius-md)] px-2 text-xs text-fg-subtle',
            'transition-colors duration-[var(--duration)] ease-[var(--ease)] hover:bg-surface-hover hover:text-fg',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.5} /> : <PanelLeftClose size={16} strokeWidth={1.5} />}
          {collapsed ? null : 'Colapsar'}
        </button>
      </div>
    </aside>
  )
}
