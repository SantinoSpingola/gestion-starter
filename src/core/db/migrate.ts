import { resolve } from 'node:path'
import { getDb, getDriver } from './client'
import { applyRlsPolicies } from './rls'
import { loggerFor } from '@/core/logger'

const log = loggerFor('migrate')

const MIGRATIONS_FOLDER = resolve(process.cwd(), 'drizzle')

/**
 * Aplica las migraciones versionadas y después las políticas de RLS.
 *
 * El orden importa: las políticas se derivan por introspección del schema real
 * (ver `rls.ts`), así que una tabla recién creada queda protegida en la misma
 * corrida en que nace.
 */
export async function runMigrations(): Promise<void> {
  const db = await getDb()
  const driver = await getDriver()

  // Los migradores de drizzle piden el tipo concreto de su driver. `DbClient`
  // es el supertipo común y en runtime es exactamente ese objeto; el migrador
  // sólo usa `session` y `dialect`, presentes en ambos.
  const concrete = db as never

  if (driver === 'pglite') {
    const { migrate } = await import('drizzle-orm/pglite/migrator')
    await migrate(concrete, { migrationsFolder: MIGRATIONS_FOLDER })
  } else {
    const { migrate } = await import('drizzle-orm/postgres-js/migrator')
    await migrate(concrete, { migrationsFolder: MIGRATIONS_FOLDER })
  }

  log.info('Migraciones aplicadas', { driver })
  await applyRlsPolicies(db)
}
