import type { z } from 'zod'

/**
 * Contrato del event bus (P3, ADR-004).
 *
 * Un evento es un hecho que ya pasó: se nombra en pasado (`lead.created`, no
 * `create_lead`) y su payload es inmutable. Los handlers reaccionan; nunca
 * modifican el evento ni le contestan al que lo publicó.
 */

export type DomainEvent<T = unknown> = {
  readonly id: string
  readonly tenantId: string
  readonly type: string
  readonly aggregateId: string
  readonly aggregateType: string
  readonly payload: T
  readonly version: number
  readonly actorId: string | null
  readonly occurredAt: Date
}

/**
 * Descriptor tipado de un evento. El schema zod valida el payload EN LA
 * PUBLICACIÓN, no en el consumo: un evento mal formado nunca llega a la tabla,
 * así que ningún handler tiene que defenderse de datos basura.
 */
export type EventDefinition<TSchema extends z.ZodType> = {
  readonly type: string
  readonly aggregateType: string
  readonly version: number
  readonly schema: TSchema
}

export function defineEvent<TSchema extends z.ZodType>(
  type: string,
  aggregateType: string,
  schema: TSchema,
  version = 1,
): EventDefinition<TSchema> {
  return { type, aggregateType, schema, version }
}

export type PayloadOf<D> = D extends EventDefinition<infer S> ? z.infer<S> : never

/**
 * Un handler es idempotente por contrato: la clave `(event_id, name)` garantiza
 * que no se lo invoque dos veces por el mismo evento, pero un reintento tras un
 * fallo parcial SÍ puede repetir trabajo. Por eso las escrituras del handler
 * usan `on conflict do nothing` o son naturalmente idempotentes.
 */
export type EventHandler = {
  /** Único y estable: es parte de la clave de idempotencia. Cambiarlo re-procesa todo. */
  readonly name: string
  /** Tipos que escucha. `'*'` para los que auditan o replican todo. */
  readonly events: readonly string[]
  /** Corre dentro de una transacción ya atada al tenant del evento. */
  handle(event: DomainEvent, context: HandlerContext): Promise<void>
}

export type HandlerContext = {
  /** Cliente transaccional, ya con `app.tenant_id` seteado. */
  readonly tx: unknown
  readonly attempt: number
}

/** Reintentos con backoff exponencial, en minutos (ADR-004). */
export const RETRY_SCHEDULE_MINUTES = [1, 5, 25, 125, 625] as const
export const MAX_ATTEMPTS = RETRY_SCHEDULE_MINUTES.length

export function nextRetryAt(attempt: number, from: Date = new Date()): Date | null {
  const minutes = RETRY_SCHEDULE_MINUTES[attempt]
  return minutes === undefined ? null : new Date(from.getTime() + minutes * 60_000)
}
