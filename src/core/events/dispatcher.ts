import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm'
import type { DbClient } from '@/core/db/types'
import { domainEvents, eventHandled } from '@/core/db/schema'
import { withSystem, withTenant } from '@/core/db/tenant'
import { loggerFor } from '@/core/logger'
import { handlersFor } from './registry'
import { type DomainEvent, type EventHandler, MAX_ATTEMPTS, nextRetryAt } from './types'

/**
 * Despachador del outbox (ADR-004).
 *
 * Toma los eventos no terminados, se los entrega a cada handler suscripto y
 * lleva la contabilidad en `event_handled`. La clave única `(event_id, handler)`
 * es la idempotencia: un evento reentregado no vuelve a ejecutar un handler que
 * ya terminó bien.
 *
 * El trabajo del handler y su marca de "hecho" viajan en la MISMA transacción,
 * así que un handler que falla a mitad de camino no deja nada aplicado.
 */

const log = loggerFor('events.dispatcher')

export type DispatchReport = {
  events: number
  succeeded: number
  failed: number
  skipped: number
}

type EventRow = typeof domainEvents.$inferSelect

export async function dispatchPending(options: { limit?: number; now?: Date } = {}): Promise<DispatchReport> {
  const limit = options.limit ?? 50
  const now = options.now ?? new Date()
  const report: DispatchReport = { events: 0, succeeded: 0, failed: 0, skipped: 0 }

  const pending = await withSystem((tx) =>
    tx
      .select()
      .from(domainEvents)
      .where(inArray(domainEvents.status, ['pending', 'processing']))
      .orderBy(asc(domainEvents.occurredAt))
      .limit(limit),
  )

  for (const row of pending) {
    report.events++
    await dispatchOne(row, now, report)
  }

  if (report.events > 0) log.info('Eventos despachados', { ...report })
  return report
}

async function dispatchOne(row: EventRow, now: Date, report: DispatchReport): Promise<void> {
  const event = toDomainEvent(row)
  const handlers = handlersFor(event.type)

  if (handlers.length === 0) {
    // Nadie escucha todavía. El evento igual queda en la tabla como histórico
    // y se puede reprocesar el día que aparezca un handler.
    await markEvent(row.id, 'done')
    return
  }

  const bookkeeping = await loadBookkeeping(row.id)
  const { anyPending, anyExhausted } = await runHandlers(event, handlers, bookkeeping, now, report)

  await markEvent(row.id, anyPending ? 'processing' : anyExhausted ? 'failed' : 'done')
}

async function runHandlers(
  event: DomainEvent,
  handlers: readonly EventHandler[],
  bookkeeping: Map<string, BookkeepingRow>,
  now: Date,
  report: DispatchReport,
): Promise<{ anyPending: boolean; anyExhausted: boolean }> {
  let anyPending = false
  let anyExhausted = false

  for (const handler of handlers) {
    const state = bookkeeping.get(handler.name)

    switch (decide(state, now)) {
      case 'skip':
        continue
      case 'dead':
        anyExhausted = true // cola de fallidos: no se reintenta solo
        continue
      case 'wait':
        anyPending = true
        report.skipped++
        continue
      case 'run':
        break
    }

    const outcome = await runHandler(event, handler, (state?.attempts ?? 0) + 1, now)

    if (outcome.ok) {
      report.succeeded++
    } else {
      report.failed++
      if (outcome.exhausted) anyExhausted = true
      else anyPending = true
    }
  }

  return { anyPending, anyExhausted }
}

/**
 * Qué hacer con un handler según su estado previo:
 * `skip` ya terminó · `dead` agotó los reintentos · `wait` todavía está en
 * backoff · `run` corresponde ejecutarlo.
 */
function decide(state: BookkeepingRow | undefined, now: Date): 'skip' | 'dead' | 'wait' | 'run' {
  if (state?.status === 'done') return 'skip'
  if (state?.status !== 'failed') return 'run'
  if (state.nextRetryAt === null) return 'dead'
  return state.nextRetryAt.getTime() > now.getTime() ? 'wait' : 'run'
}

type Outcome = { ok: true } | { ok: false; exhausted: boolean }

async function runHandler(event: DomainEvent, handler: EventHandler, attempt: number, now: Date): Promise<Outcome> {
  try {
    // El efecto del handler y su marca de "hecho" comparten transacción: o
    // quedan los dos, o no queda ninguno.
    await withTenant({ tenantId: event.tenantId, userId: event.actorId }, async (tx) => {
      await handler.handle(event, { tx, attempt })
      await upsertBookkeeping(tx, {
        tenantId: event.tenantId,
        eventId: event.id,
        handlerName: handler.name,
        status: 'done',
        attempts: attempt,
        lastError: null,
        nextRetryAt: null,
      })
    })
    return { ok: true }
  } catch (error) {
    const retryAt = attempt >= MAX_ATTEMPTS ? null : nextRetryAt(attempt, now)
    const message = error instanceof Error ? error.message : String(error)

    log.error('Handler falló', { handler: handler.name, event: event.type, eventId: event.id, attempt, error })

    await withSystem((tx) =>
      upsertBookkeeping(tx, {
        tenantId: event.tenantId,
        eventId: event.id,
        handlerName: handler.name,
        status: 'failed',
        attempts: attempt,
        lastError: message.slice(0, 2000),
        nextRetryAt: retryAt,
      }),
    )

    return { ok: false, exhausted: retryAt === null }
  }
}

type BookkeepingRow = {
  tenantId: string
  eventId: string
  handlerName: string
  status: 'done' | 'failed'
  attempts: number
  lastError: string | null
  nextRetryAt: Date | null
}

async function upsertBookkeeping(tx: DbClient, row: BookkeepingRow): Promise<void> {
  await tx
    .insert(eventHandled)
    .values(row)
    .onConflictDoUpdate({
      target: [eventHandled.eventId, eventHandled.handlerName],
      set: {
        status: row.status,
        attempts: row.attempts,
        lastError: row.lastError,
        nextRetryAt: row.nextRetryAt,
        updatedAt: new Date(),
      },
    })
}

async function loadBookkeeping(eventId: string): Promise<Map<string, BookkeepingRow>> {
  const rows = await withSystem((tx) =>
    tx
      .select({
        tenantId: eventHandled.tenantId,
        eventId: eventHandled.eventId,
        handlerName: eventHandled.handlerName,
        status: eventHandled.status,
        attempts: eventHandled.attempts,
        lastError: eventHandled.lastError,
        nextRetryAt: eventHandled.nextRetryAt,
      })
      .from(eventHandled)
      .where(eq(eventHandled.eventId, eventId)),
  )

  return new Map(
    rows
      .filter((r): r is BookkeepingRow => r.status === 'done' || r.status === 'failed')
      .map((r) => [r.handlerName, r]),
  )
}

async function markEvent(eventId: string, status: 'processing' | 'done' | 'failed'): Promise<void> {
  await withSystem((tx) => tx.update(domainEvents).set({ status }).where(eq(domainEvents.id, eventId)))
}

function toDomainEvent(row: EventRow): DomainEvent {
  return {
    id: row.id,
    tenantId: row.tenantId,
    type: row.type,
    aggregateId: row.aggregateId,
    aggregateType: row.aggregateType,
    payload: row.payload,
    version: row.version,
    actorId: row.actorId,
    occurredAt: row.occurredAt,
  }
}

// ── Cola de fallidos (UI de administración) ─────────────────────────────────

export type FailedEntry = {
  eventId: string
  eventType: string
  handlerName: string
  attempts: number
  lastError: string | null
  occurredAt: Date
  aggregateType: string
  aggregateId: string
}

/** Handlers que agotaron sus reintentos. Es lo que se ve en Administración → Eventos. */
export async function listFailed(tenantId: string, limit = 100): Promise<FailedEntry[]> {
  return withTenant({ tenantId, userId: null }, (tx) =>
    tx
      .select({
        eventId: eventHandled.eventId,
        eventType: domainEvents.type,
        handlerName: eventHandled.handlerName,
        attempts: eventHandled.attempts,
        lastError: eventHandled.lastError,
        occurredAt: domainEvents.occurredAt,
        aggregateType: domainEvents.aggregateType,
        aggregateId: domainEvents.aggregateId,
      })
      .from(eventHandled)
      .innerJoin(domainEvents, eq(domainEvents.id, eventHandled.eventId))
      .where(and(eq(eventHandled.status, 'failed'), isNull(eventHandled.nextRetryAt)))
      .orderBy(asc(domainEvents.occurredAt))
      .limit(limit),
  )
}

/** Devuelve un handler agotado a la cola, reseteando su contador. */
export async function retryFailed(tenantId: string, eventId: string, handlerName: string): Promise<void> {
  await withTenant({ tenantId, userId: null }, async (tx) => {
    await tx
      .update(eventHandled)
      .set({ status: 'failed', attempts: 0, nextRetryAt: new Date(), updatedAt: new Date() })
      .where(and(eq(eventHandled.eventId, eventId), eq(eventHandled.handlerName, handlerName)))
    await tx.update(domainEvents).set({ status: 'processing' }).where(eq(domainEvents.id, eventId))
  })
}

/** Cuántos hay esperando, para el badge del sidebar. */
export async function countPending(tenantId: string): Promise<{ pending: number; failed: number }> {
  return withTenant({ tenantId, userId: null }, async (tx) => {
    const [row] = await tx
      .select({
        pending: sql<number>`count(*) filter (where ${domainEvents.status} in ('pending','processing'))::int`,
        failed: sql<number>`count(*) filter (where ${domainEvents.status} = 'failed')::int`,
      })
      .from(domainEvents) // sin `where`: RLS ya acota al tenant actual

    return row ?? { pending: 0, failed: 0 }
  })
}
