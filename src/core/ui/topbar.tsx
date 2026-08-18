'use client'

import * as DropdownMenu from '@radix-ui/react-dropdown-menu'
import { ChevronDown, LogOut, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import type { Command } from '@/core/navigation'
import { CommandPalette } from './command-palette'
import { cn } from './cn'

/** Topbar de 48px: migas a la izquierda, buscador al centro, cuenta a la derecha. */

export type Crumb = { label: string; href?: string }

type TopbarProps = {
  crumbs: readonly Crumb[]
  commands: readonly Command[]
  user: { name: string; email: string; roleName: string }
  onSignOut: () => Promise<void>
}

export function Topbar({ crumbs, commands, user, onSignOut }: TopbarProps) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-4 border-b border-border bg-surface px-4">
      <nav aria-label="Ruta" className="min-w-0 flex-1">
        <ol className="flex items-center gap-1.5 text-sm">
          {crumbs.map((crumb, index) => {
            const last = index === crumbs.length - 1
            return (
              <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
                {index > 0 ? (
                  <span aria-hidden="true" className="text-fg-subtle">
                    /
                  </span>
                ) : null}
                {crumb.href && !last ? (
                  <Link href={crumb.href} className="truncate text-fg-muted hover:text-fg">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className={cn('truncate', last ? 'font-medium text-fg' : 'text-fg-muted')}>{crumb.label}</span>
                )}
              </li>
            )
          })}
        </ol>
      </nav>

      <div className="hidden flex-1 justify-center sm:flex">
        <CommandPalette commands={commands} />
      </div>

      <div className="flex flex-1 items-center justify-end gap-1">
        <ThemeToggle />
        <AccountMenu user={user} onSignOut={onSignOut} />
      </div>
    </header>
  )
}

/**
 * Interruptor de tema: dos posiciones, no un ciclo de tres.
 *
 * El modo "sistema" existía antes pero complicaba el gesto — un tercer estado
 * intermedio que nadie pedía. Este switch es el mismo patrón que el de
 * Instagram: una perilla que se desliza entre sol y luna, y el estado que
 * queda es siempre el explícito, nunca "lo que decida el sistema operativo".
 */
function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const isDark = mounted && resolvedTheme === 'dark'

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      title={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      className={cn(
        'relative flex h-6 w-11 shrink-0 items-center rounded-full px-0.5',
        'transition-colors duration-[var(--duration)] ease-[var(--ease)]',
        isDark ? 'bg-accent-600' : 'bg-surface-active',
        !mounted && 'invisible',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex size-5 items-center justify-center rounded-full bg-surface shadow-popover',
          'transition-transform duration-[var(--duration)] ease-[var(--ease)]',
          isDark && 'translate-x-5',
        )}
      >
        {isDark ? (
          <Moon size={12} strokeWidth={2} className="text-accent-600" />
        ) : (
          <Sun size={12} strokeWidth={2} className="text-fg-subtle" />
        )}
      </span>
    </button>
  )
}

function AccountMenu({ user, onSignOut }: { user: TopbarProps['user']; onSignOut: TopbarProps['onSignOut'] }) {
  const initials = user.name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        className={cn(
          'flex h-8 items-center gap-1.5 rounded-[var(--radius-md)] pr-1.5 pl-1 text-sm',
          'transition-colors duration-[var(--duration)] ease-[var(--ease)] hover:bg-surface-hover',
        )}
      >
        <span className="flex size-6 items-center justify-center rounded-full bg-accent-600 text-2xs font-semibold text-fg-on-accent">
          {initials}
        </span>
        <ChevronDown size={14} strokeWidth={1.5} className="text-fg-subtle" />
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 w-56 rounded-[var(--radius-lg)] border border-border bg-surface-raised p-1 shadow-popover"
        >
          <div className="px-2 py-1.5">
            <p className="truncate text-sm font-medium text-fg">{user.name}</p>
            <p className="truncate text-xs text-fg-subtle">{user.email}</p>
            <p className="mt-1 text-xs text-fg-muted">{user.roleName}</p>
          </div>

          <DropdownMenu.Separator className="my-1 h-px bg-border" />

          <DropdownMenu.Item
            onSelect={() => void onSignOut()}
            className="flex h-8 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] px-2 text-sm text-fg-muted outline-none data-[highlighted]:bg-surface-hover data-[highlighted]:text-fg"
          >
            <LogOut size={15} strokeWidth={1.5} />
            Cerrar sesión
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  )
}
