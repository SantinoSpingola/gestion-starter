import { sql } from 'drizzle-orm'
import type { DbClient } from './types'
import { APP_DB_ROLE } from '@/core/config/app'
import { loggerFor } from '@/core/logger'

/**
 * Políticas de RLS, derivadas del schema real por introspección.
 *
 * Se generan en vez de escribirse a mano a propósito: una tabla nueva queda
 * protegida sola. La alternativa —acordarse de agregar la política en cada
 * migración— es exactamente el olvido que causa una fuga entre clientes.
 *
 * Es idempotente: se puede correr en cada `db:push` sin efectos.
 */

const log = loggerFor('rls')

const APP_ROLE = APP_DB_ROLE

/** Roles que PostgREST expone a internet. El sistema no los usa. */
const DATA_API_ROLES = ['anon', 'authenticated'] as const

/**
 * Tablas que a propósito NO llevan `tenant_id` porque su aislamiento se expresa
 * distinto. Cada una recibe su política a mano más abajo; la lista es corta y
 * cerrada justamente para que agregar una sea una decisión consciente.
 */
const SPECIAL_POLICIES: Readonly<Record<string, string>> = {
  // El tenant se aísla por su propia clave primaria.
  tenants: `id = current_setting('app.tenant_id', true)::uuid`,
  // Un usuario es visible si comparte membresía con el tenant actual: un
  // comercial nunca ve el padrón de usuarios de otro cliente.
  users: `exists (
    select 1 from memberships m
    where m.user_id = users.id
      and m.tenant_id = current_setting('app.tenant_id', true)::uuid
  )`,
}

/** Tablas de infraestructura de migraciones: no las toca el rol de aplicación. */
const IGNORED_TABLES = new Set(['__drizzle_migrations'])

type TableRow = { table_name: string; has_tenant: boolean }

export async function applyRlsPolicies(db: DbClient): Promise<{ tables: number }> {
  await ensureAppRole(db)
  const dataApiRoles = await existingDataApiRoles(db)

  const result = await db.execute<TableRow>(sql`
    select
      t.tablename as table_name,
      exists (
        select 1 from information_schema.columns c
        where c.table_schema = 'public' and c.table_name = t.tablename and c.column_name = 'tenant_id'
      ) as has_tenant
    from pg_tables t
    where t.schemaname = 'public'
    order by t.tablename
  `)

  const rows = readRows<TableRow>(result)
  let protectedCount = 0

  for (const { table_name: table, has_tenant: hasTenant } of rows) {
    if (IGNORED_TABLES.has(table)) continue

    await grantTo(db, table, dataApiRoles)
    await enableRls(db, table)

    const special = SPECIAL_POLICIES[table]
    if (special) {
      await replacePolicy(db, table, 'tenant_isolation', special)
    } else if (hasTenant) {
      await replacePolicy(db, table, 'tenant_isolation', `tenant_id = current_setting('app.tenant_id', true)::uuid`)
    } else {
      // Sin `tenant_id` y sin política propia no hay forma de aislar: cerramos
      // la tabla en vez de dejarla abierta. Que aparezca una acá es un bug de
      // diseño, y `db:check` lo convierte en un fallo de la compuerta.
      await replacePolicy(db, table, 'deny_all', 'false')
      log.warn('Tabla sin tenant_id ni política propia: queda cerrada', { table })
    }
    protectedCount++
  }

  log.info('Políticas de RLS aplicadas', { tables: protectedCount })
  return { tables: protectedCount }
}

async function ensureAppRole(db: DbClient): Promise<void> {
  // El rol NO tiene BYPASSRLS ni LOGIN: sólo se llega vía `set local role`.
  // Va con `sql.raw` porque un bloque DO no acepta parámetros; el nombre del rol
  // es una constante del módulo, no entra nada del usuario.
  await db.execute(
    sql.raw(`
      do $$
      begin
        if not exists (select 1 from pg_roles where rolname = '${APP_ROLE}') then
          create role ${APP_ROLE} nologin;
        end if;
        grant ${APP_ROLE} to current_user;
      exception when duplicate_object then null;
      end $$;
    `),
  )
  await db.execute(sql.raw(`grant usage on schema public to ${APP_ROLE}`))
}

async function grantTo(db: DbClient, table: string, dataApiRoles: readonly string[]): Promise<void> {
  await db.execute(sql.raw(`grant select, insert, update, delete on table public."${table}" to ${APP_ROLE}`))

  for (const role of dataApiRoles) {
    await db.execute(sql.raw(`revoke all on table public."${table}" from ${role}`))
  }
}

/**
 * Cuáles de los roles de la Data API existen en esta base.
 *
 * Se pregunta **una vez, antes de empezar**, en vez de intentar el `revoke` y
 * atrapar el error. La diferencia no es de estilo: en Postgres, una sentencia
 * que falla dentro de una transacción la deja abortada, y todo lo que venga
 * después falla con "current transaction is aborted". El `try/catch` tragaba el
 * error pero no la transacción, así que en PGlite —donde estos roles no
 * existen— envenenaba el resto de la migración.
 *
 * Por qué se revoca: Supabase otorga por defecto todos los permisos sobre
 * `public` a `anon` y `authenticated`, que son los que PostgREST atiende desde
 * internet. El sistema no usa la Data API. La RLS ya les negaría las filas, así que
 * esto no tapa una fuga; quita la segunda mitad del problema, que es que alguien
 * agregue una política amplia y abra la base sin darse cuenta.
 */
async function existingDataApiRoles(db: DbClient): Promise<string[]> {
  // Se traen todos los roles y se filtra en JavaScript en vez de mandar el
  // arreglo como parámetro: interpolar un array en una plantilla `sql` lo aplana
  // y Postgres lo rechaza. `pg_roles` tiene una decena de filas, así que el
  // filtro acá no cuesta nada y funciona igual en los dos drivers.
  const result = await db.execute<{ rolname: string }>(sql`select rolname from pg_roles`)
  const existing = new Set(readRows<{ rolname: string }>(result).map((row) => row.rolname))

  return DATA_API_ROLES.filter((role) => existing.has(role))
}

async function enableRls(db: DbClient, table: string): Promise<void> {
  await db.execute(sql.raw(`alter table public."${table}" enable row level security`))
  // `force` para que la política también aplique al dueño de la tabla.
  await db.execute(sql.raw(`alter table public."${table}" force row level security`))
}

async function replacePolicy(db: DbClient, table: string, name: string, predicate: string): Promise<void> {
  await db.execute(sql.raw(`drop policy if exists ${name} on public."${table}"`))
  await db.execute(
    sql.raw(
      `create policy ${name} on public."${table}" as permissive for all to ${APP_ROLE} using (${predicate}) with check (${predicate})`,
    ),
  )
}

/** drizzle devuelve `{ rows }` con postgres-js y con PGlite; los scripts, un array. */
function readRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[]
  if (result && typeof result === 'object' && 'rows' in result) {
    const { rows } = result as { rows: unknown }
    if (Array.isArray(rows)) return rows as T[]
  }
  return []
}
