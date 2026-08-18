import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'

/**
 * Tipo del cliente de base de datos, separado de `client.ts` a propósito.
 *
 * Los repositorios necesitan NOMBRAR el tipo del cliente transaccional, pero no
 * deben poder obtener el cliente global (ADR-005). Importar el tipo desde acá es
 * gratis; importar `client.ts` está prohibido por lint fuera de `core/db`.
 */

type EmptySchema = Record<string, never>

/** Supertipo común a los dos drivers y también a una transacción. */
export type DbClient = PgDatabase<PgQueryResultHKT, EmptySchema, EmptySchema>
