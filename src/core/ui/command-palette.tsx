'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { Search } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import type { Command } from '@/core/navigation'
import { iconFor } from './icons'
import { cn } from './cn'

/**
 * Command palette (⌘K / Ctrl+K).
 *
 * Navegación y acciones, agrupadas y recorribles con el teclado. La búsqueda de
 * entidades se suma en la Iteración 1, cuando haya entidades que buscar; hoy
 * mostrar un campo que no encuentra nada sería una promesa vacía.
 */

export function CommandPalette({ commands }: { commands: readonly Command[] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [cursor, setCursor] = useState(0)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((previous) => !previous)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return commands

    return commands.filter((command) => {
      const haystack = [command.label, ...(command.keywords ?? [])].join(' ').toLowerCase()
      return haystack.includes(term)
    })
  }, [commands, query])

  // El cursor vuelve al principio en cuanto cambia el conjunto de resultados.
  useEffect(() => setCursor(0), [query])

  const grouped = useMemo(() => {
    const order: Command['group'][] = ['Ir a', 'Crear', 'Acciones']
    return order
      .map((group) => ({ group, items: matches.filter((c) => c.group === group) }))
      .filter((section) => section.items.length > 0)
  }, [matches])

  const flat = grouped.flatMap((section) => section.items)

  function run(command: Command) {
    setOpen(false)
    setQuery('')
    router.push(command.href)
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setCursor((c) => (c + 1) % Math.max(flat.length, 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setCursor((c) => (c - 1 + flat.length) % Math.max(flat.length, 1))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const command = flat[cursor]
      if (command) run(command)
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'flex h-7 w-full max-w-[320px] items-center gap-2 rounded-[var(--radius-md)] border border-border',
          'bg-surface px-2 text-xs text-fg-subtle',
          'transition-colors duration-[var(--duration)] ease-[var(--ease)] hover:border-border-strong hover:text-fg-muted',
        )}
      >
        <Search size={14} strokeWidth={1.5} />
        <span>Buscar</span>
        <kbd className="ml-auto rounded-[var(--radius-sm)] border border-border px-1 font-mono text-2xs text-fg-subtle">
          ⌘K
        </kbd>
      </button>

      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-neutral-950/25 dark:bg-neutral-950/55" />
          <Dialog.Content
            onKeyDown={onKeyDown}
            className={cn(
              'fixed top-[18%] left-1/2 z-50 w-[min(92vw,540px)] -translate-x-1/2',
              'overflow-hidden rounded-[var(--radius-lg)] border border-border bg-surface-raised shadow-modal',
            )}
          >
            <Dialog.Title className="sr-only">Buscar y ejecutar acciones</Dialog.Title>

            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search size={15} strokeWidth={1.5} className="text-fg-subtle" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar pantallas y acciones"
                aria-label="Buscar pantallas y acciones"
                className="h-11 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-fg-subtle"
              />
            </div>

            <div className="max-h-[min(52vh,380px)] overflow-y-auto p-1.5">
              {flat.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-fg-subtle">Nada coincide con “{query}”</p>
              ) : (
                grouped.map((section) => (
                  <div key={section.group} className="mb-1 last:mb-0">
                    <p className="label-caps px-2 py-1">{section.group}</p>
                    <ul>
                      {section.items.map((command) => {
                        const index = flat.indexOf(command)
                        const Icon = iconFor(command.icon)

                        return (
                          <li key={command.id}>
                            <button
                              type="button"
                              onClick={() => run(command)}
                              onMouseMove={() => setCursor(index)}
                              className={cn(
                                'flex h-8 w-full items-center gap-2.5 rounded-[var(--radius-md)] px-2 text-left text-sm',
                                index === cursor ? 'bg-surface-active text-fg' : 'text-fg-muted',
                              )}
                            >
                              <Icon size={15} strokeWidth={1.5} className="shrink-0 text-fg-subtle" />
                              {command.label}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
