import 'server-only'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { APP } from '@/core/config/app'
import { env } from '@/core/config/env'
import { loggerFor } from '@/core/logger'

/**
 * Cliente de base de datos con driver dual (ADR-002).
 *
 * NADIE importa este archivo salvo `src/core/db/*`. El resto del sistema entra
 * por `withTenant()` o `withSystem()`, que son los que garantizan el aislamiento
 * (ADR-005). Hay una regla de ESLint que lo hace cumplir.
 *
 * El schema NO se le pasa a drizzle a propósito: la API relacional (`db.query`)
 * necesita un grafo global de todas las tablas de todos los módulos, que es
 * exactamente el acoplamiento que P1 y P2 prohíben. Usamos `select` explícito.
 */

const log = loggerFor('db')

type EmptySchema = Record<string, never>

/** Supertipo común a los dos drivers y también a una transacción. */
export type DbClient = PgDatabase<PgQueryResultHKT, EmptySchema, EmptySchema>

type Handle = {
  db: DbClient
  /** Cierra la conexión. Lo usan los scripts y el teardown de los tests. */
  close: () => Promise<void>
  driver: 'pglite' | 'postgres'
}

async function createPglite(): Promise<Handle> {
  const { PGlite } = await import('@electric-sql/pglite')
  const { drizzle } = await import('drizzle-orm/pglite')

  const dir = env().PGLITE_DIR
  const client = new PGlite(dir)
  await client.waitReady
  log.info('Base de datos lista', { driver: 'pglite', dir })

  return { db: drizzle(client) as unknown as DbClient, close: () => client.close(), driver: 'pglite' }
}

async function createPostgres(): Promise<Handle> {
  const { default: postgres } = await import('postgres')
  const { drizzle } = await import('drizzle-orm/postgres-js')

  const url = env().DATABASE_URL
  if (!url) throw new Error('DATABASE_URL es obligatoria con DATABASE_DRIVER=postgres')

  /**
   * **Una sola conexión por instancia, también en producción.**
   *
   * Serverless invierte la intuición del pool: no hay un proceso largo que
   * multiplexe muchas peticiones, hay muchas instancias efímeras que atienden de
   * a una. Un pool de diez por instancia no da paralelismo — multiplica por diez
   * lo que cada instancia retiene del pooler, y con quince slots del lado de
   * Supabase alcanzan dos instancias para dejar sin conexiones al resto.
   *
   * Pasó en producción: la bandeja abierta más un webhook entrante agotaron el
   * pooler y falló todo por igual, desde el mensaje hasta el favicon.
   *
   * `prepare: false` es obligatorio con el pooler en modo transacción: las
   * sentencias preparadas viven en una sesión, y ahí la sesión cambia entre
   * consultas.
   */
  const client = postgres(url, {
    max: 1,
    prepare: false,
    // Devuelve la conexión al pooler en vez de retenerla hasta que la instancia
    // muera, que en serverless puede ser mucho después de la última petición.
    idle_timeout: 20,
    connect_timeout: 10,
  })
  log.info('Base de datos lista', { driver: 'postgres' })

  return { db: drizzle(client) as unknown as DbClient, close: () => client.end(), driver: 'postgres' }
}

/**
 * Una sola instancia por proceso, cacheada en `globalThis` para sobrevivir al
 * hot reload de Next (que reevalúa los módulos y, sin esto, abriría una base
 * PGlite nueva en cada guardado hasta quedarse sin descriptores).
 */
const CACHE_KEY = Symbol.for(`${APP.slug}.db.handle`)
type Global = typeof globalThis & { [CACHE_KEY]?: Promise<Handle> }

function connect(): Promise<Handle> {
  const scope = globalThis as Global
  scope[CACHE_KEY] ??= env().DATABASE_DRIVER === 'pglite' ? createPglite() : createPostgres()
  return scope[CACHE_KEY]
}

export async function getDb(): Promise<DbClient> {
  return (await connect()).db
}

export async function getDriver(): Promise<'pglite' | 'postgres'> {
  return (await connect()).driver
}

export async function closeDb(): Promise<void> {
  const scope = globalThis as Global
  const pending = scope[CACHE_KEY]
  if (!pending) return
  delete scope[CACHE_KEY]
  await (await pending).close()
}
