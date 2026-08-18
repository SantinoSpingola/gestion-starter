import type { DbClient } from '@/core/db/types'
import { domainEvents } from '@/core/db/schema'
import { type AppError, type Result, err, ok, validationError } from '@/core/result'
import type { z } from 'zod'
import type { EventDefinition } from './types'

/**
 * Publicación de eventos (outbox, ADR-004).
 *
 * `publish` recibe el MISMO cliente transaccional que la mutación de negocio.
 * Esa es toda la garantía: si la transacción hace rollback, el evento se va con
 * ella; si commitea, el evento quedó. No puede existir uno sin el otro.
 */

export type PublishInput<TPayload> = {
  tenantId: string
  aggregateId: string
  payload: TPayload
  actorId?: string | null
  occurredAt?: Date
}

export async function publish<TSchema extends z.ZodType>(
  tx: DbClient,
  definition: EventDefinition<TSchema>,
  input: PublishInput<z.input<TSchema>>,
): Promise<Result<{ id: string }, AppError>> {
  const parsed = definition.schema.safeParse(input.payload)
  if (!parsed.success) {
    return err(
      validationError('event_payload_invalid', `El payload de ${definition.type} no cumple su contrato`, {
        cause: parsed.error.issues,
      }),
    )
  }

  const [row] = await tx
    .insert(domainEvents)
    .values({
      tenantId: input.tenantId,
      type: definition.type,
      aggregateType: definition.aggregateType,
      aggregateId: input.aggregateId,
      payload: parsed.data as Record<string, unknown>,
      version: definition.version,
      actorId: input.actorId ?? null,
      occurredAt: input.occurredAt ?? new Date(),
      status: 'pending',
    })
    .returning({ id: domainEvents.id })

  // `returning` sobre un insert de una fila siempre trae una fila; si no, la
  // transacción ya habría lanzado.
  return row ? ok(row) : err(validationError('event_not_persisted', 'No se pudo registrar el evento'))
}
