import 'dotenv/config'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import { sql } from 'drizzle-orm'
import { applyRlsPolicies } from '@/core/db/rls'

/**
 * Compuerta `pnpm db:check` (sección 6.3).
 *
 * Verifica tres cosas, todas contra una base descartable en memoria — no toca
 * la base de desarrollo ni necesita credenciales:
 *
 *   1. el historial de migraciones es consistente (`drizzle-kit check`);
 *   2. las migraciones aplican desde cero sin errores;
 *   3. TODA tabla queda con RLS activa y con al menos una política.
 *
 * El punto 3 es el que importa: es la verificación mecánica de que nadie
 * agregó una tabla y se olvidó de aislarla por tenant.
 */

const EXPECTED_WITHOUT_RLS = new Set(['__drizzle_migrations'])

type TableCheck = { table_name: string; rls_enabled: boolean; policies: number }

function readRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[]
  if (result && typeof result === 'object' && 'rows' in result) {
    const { rows } = result as { rows: unknown }
    if (Array.isArray(rows)) return rows as T[]
  }
  return []
}

async function main(): Promise<void> {
  console.log('1/3  Consistencia del historial de migraciones…')
  execFileSync('pnpm', ['exec', 'drizzle-kit', 'check'], { stdio: 'inherit', shell: process.platform === 'win32' })

  console.log('2/3  Aplicando migraciones desde cero…')
  const client = new PGlite() // en memoria: se descarta al terminar
  await client.waitReady
  const db = drizzle(client)
  await migrate(db as never, { migrationsFolder: resolve(process.cwd(), 'drizzle') })

  console.log('3/3  Verificando RLS en todas las tablas…')
  await applyRlsPolicies(db as never)

  const result = await db.execute(sql`
    select
      c.relname as table_name,
      c.relrowsecurity as rls_enabled,
      (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname) as policies
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
    order by c.relname
  `)

  const problems = readRows<TableCheck>(result)
    .filter((row) => !EXPECTED_WITHOUT_RLS.has(row.table_name))
    .filter((row) => !row.rls_enabled || row.policies < 1)

  await client.close()

  if (problems.length > 0) {
    console.error('\nTablas sin aislamiento por tenant:')
    for (const p of problems) {
      console.error(`  · ${p.table_name} — rls=${p.rls_enabled} políticas=${p.policies}`)
    }
    console.error('\nToda tabla de negocio necesita `tenant_id` y su política. Ver ADR-005.')
    process.exit(1)
  }

  console.log('Schema, migraciones y RLS consistentes.')
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
