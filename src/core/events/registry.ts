import type { EventHandler } from './types'
import { loggerFor } from '@/core/logger'

/**
 * Registro de handlers.
 *
 * Cada módulo declara los suyos en su `events.ts` y los registra desde su
 * `index.ts`. El despachador no conoce a ningún módulo: sólo consulta acá. Esto
 * es lo que permite que WhatsApp, IA, email o webhooks entren después
 * suscribiéndose, sin tocar un solo caso de uso existente (sección 9).
 */

const log = loggerFor('events.registry')

const handlers = new Map<string, EventHandler>()

export function registerHandler(handler: EventHandler): void {
  const existing = handlers.get(handler.name)
  if (existing && existing !== handler) {
    throw new Error(
      `Ya hay un handler llamado "${handler.name}". El nombre es parte de la clave de idempotencia y debe ser único.`,
    )
  }
  handlers.set(handler.name, handler)
  log.debug('Handler registrado', { handler: handler.name, events: handler.events })
}

export function registerHandlers(list: readonly EventHandler[]): void {
  for (const handler of list) registerHandler(handler)
}

/** Handlers suscriptos a un tipo, más los comodín. El orden es estable por nombre. */
export function handlersFor(eventType: string): EventHandler[] {
  return [...handlers.values()]
    .filter((h) => h.events.includes('*') || h.events.includes(eventType))
    .sort((a, b) => a.name.localeCompare(b.name))
}

export const allHandlers = (): EventHandler[] => [...handlers.values()].sort((a, b) => a.name.localeCompare(b.name))

/** Sólo para tests. */
export function clearHandlers(): void {
  handlers.clear()
}
