import 'dotenv/config'
import { sql } from 'drizzle-orm'
import { closeDb } from '@/core/db/client'
import { withSystemUnwrapped } from '@/core/db/tenant'

/**
 * Verifica que la Data API de Supabase no exponga ninguna tabla.
 *
 * El sistema **no usa PostgREST**: se conecta por Drizzle con su propio rol y su
 * propia RLS (ADR-005). Pero el esquema `public` de Supabase queda expuesto por
 * defecto a los roles `anon` y `authenticated`, así que cualquier permiso suelto
 * ahí es una puerta abierta a internet que nadie está mirando.
 *
 * Este script lista lo que esos roles pueden tocar. Lo correcto es que devuelva
 * cero filas.
 */
type Grant = { grantee: string; table_name: string; privilege_type: string }

async function main(): Promise<void> {
  const result = await withSystemUnwrapped((db) =>
    db.execute<Grant>(sql`
      select grantee, table_name, privilege_type
      from information_schema.role_table_grants
      where table_schema = 'public'
        and grantee in ('anon', 'authenticated', 'public')
      order by grantee, table_name
    `),
  )

  const rows = Array.isArray(result) ? result : ((result as { rows?: Grant[] }).rows ?? [])

  if (rows.length === 0) {
    process.stdout.write('OK: anon y authenticated no tienen permisos sobre public.\n')
  } else {
    const byRole = new Map<string, Set<string>>()
    for (const row of rows) {
      const set = byRole.get(row.grantee) ?? new Set()
      set.add(row.table_name)
      byRole.set(row.grantee, set)
    }

    process.stdout.write('EXPUESTO — estos roles llegan a estas tablas por la Data API:\n')
    for (const [role, tables] of byRole) {
      process.stdout.write(`  ${role}: ${[...tables].join(', ')}\n`)
    }
    process.exitCode = 1
  }

  await closeDb()
}

main().catch(async (error: unknown) => {
  process.stderr.write(`${String(error)}\n`)
  await closeDb()
  process.exitCode = 1
})
