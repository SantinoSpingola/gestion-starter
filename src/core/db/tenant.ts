import 'server-only'
import { sql } from 'drizzle-orm'
import { getDb } from './client'
import type { DbClient } from './types'

/**
 * Aislamiento por tenant (ADR-005).
 *
 * `withTenant` abre una transacción, declara el tenant en una variable de sesión
 * de Postgres y baja el rol de aplicación (sin BYPASSRLS). A partir de ahí, la
 * política de RLS de cada tabla filtra sola: aunque una query se olvide del
 * `where tenant_id`, el motor no devuelve filas de otro cliente.
 *
 * `SET LOCAL` muere con la transacción, así que no hay contaminación entre
 * requests que compartan conexión.
 */

/** Rol de aplicación: sin BYPASSRLS. Se crea en `sql/rls.sql`. */
import { APP_DB_ROLE } from '@/core/config/app'

const APP_ROLE = APP_DB_ROLE

export type TenantContext = {
  readonly tenantId: string
  readonly userId: string | null
}

/**
 * Ejecuta `fn` dentro de una transacción atada a un tenant.
 *
 * El cliente transaccional se pasa por parámetro: ningún repositorio importa el
 * cliente global, así que es imposible escribir una query que se salte esto.
 */
export async function withTenant<T>(context: TenantContext, fn: (tx: DbClient) => Promise<T>): Promise<T> {
  const db = await getDb()

  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.tenant_id', ${context.tenantId}, true)`)
    await tx.execute(sql`select set_config('app.user_id', ${context.userId ?? ''}, true)`)
    await tx.execute(sql.raw(`set local role ${APP_ROLE}`))
    return fn(tx as unknown as DbClient)
  })
}

/**
 * Ejecuta con privilegios de sistema, SIN filtro de tenant.
 *
 * Reservado para: login (hay que encontrar al usuario antes de saber su tenant),
 * migraciones, seed, el despachador de eventos y los jobs de cron. Cada uso
 * nuevo se justifica en la revisión: es la única puerta que saltea RLS.
 */
export async function withSystem<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
  const db = await getDb()
  return db.transaction(async (tx) => fn(tx as unknown as DbClient))
}

/**
 * Igual que `withSystem` pero sin transacción, para el DDL de migraciones y
 * seed (Postgres no permite ciertos comandos dentro de una transacción).
 */
export async function withSystemUnwrapped<T>(fn: (db: DbClient) => Promise<T>): Promise<T> {
  return fn(await getDb())
}
