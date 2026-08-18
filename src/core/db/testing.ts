import { sql } from 'drizzle-orm'
import { getDb } from './client'
import { runMigrations } from './migrate'
import { withSystem } from './tenant'
import { roles, tenants, users, memberships } from './schema'

/**
 * Andamiaje de los tests de integración.
 *
 * Corre contra PGlite en memoria (ver `vitest.setup.ts`): base real de Postgres,
 * con RLS de verdad, descartable y sin credenciales. Es lo que permite testear
 * el aislamiento por tenant en serio y no simulándolo.
 */

let migrated = false

export async function setupTestDb(): Promise<void> {
  if (migrated) return
  await runMigrations()
  migrated = true
}

/** Vacía las tablas de negocio entre tests, sin volver a migrar. */
export async function truncateAll(): Promise<void> {
  const db = await getDb()
  await db.execute(sql`
    do $$
    declare t record;
    begin
      for t in
        select tablename from pg_tables
        where schemaname = 'public' and tablename <> '__drizzle_migrations'
      loop
        execute format('truncate table public.%I cascade', t.tablename);
      end loop;
    end $$;
  `)
}

export type TestTenant = {
  tenantId: string
  userId: string
  roleId: string
}

/**
 * Crea un tenant con un usuario y un rol. Los tests que verifican aislamiento
 * arman dos y comprueban que uno no puede leer lo del otro.
 */
export async function createTestTenant(
  name: string,
  permissions: readonly string[] = ['*'],
): Promise<TestTenant> {
  return withSystem(async (tx) => {
    const [tenant] = await tx
      .insert(tenants)
      .values({ slug: `${name}-${Date.now()}-${Math.trunc(performance.now())}`, name })
      .returning({ id: tenants.id })
    if (!tenant) throw new Error('No se pudo crear el tenant de prueba')

    const [role] = await tx
      .insert(roles)
      .values({ tenantId: tenant.id, key: 'owner', name: 'Dueño', permissions: [...permissions], system: true })
      .returning({ id: roles.id })
    if (!role) throw new Error('No se pudo crear el rol de prueba')

    const [user] = await tx
      .insert(users)
      .values({ email: `${name}-${crypto.randomUUID()}@test.local`, name: `Usuario ${name}` })
      .returning({ id: users.id })
    if (!user) throw new Error('No se pudo crear el usuario de prueba')

    await tx.insert(memberships).values({ tenantId: tenant.id, userId: user.id, roleId: role.id })

    return { tenantId: tenant.id, userId: user.id, roleId: role.id }
  })
}
