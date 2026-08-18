import 'dotenv/config'
import { sql } from 'drizzle-orm'
import { hashPassword } from '@/core/auth/password'
import { APP } from '@/core/config/app'
import { closeDb } from '@/core/db/client'
import { runMigrations } from '@/core/db/migrate'
import { memberships, roles, tenants, users } from '@/core/db/schema'
import { withSystem } from '@/core/db/tenant'
import { loggerFor } from '@/core/logger'
import { SYSTEM_ROLES } from '@/core/rbac/roles'

/**
 * Datos semilla.
 *
 * Deja el sistema en el mínimo estado desde el que se puede entrar: dos
 * tenants —para poder demostrar el aislamiento, que con uno solo nunca se
 * prueba— con sus roles del sistema y un usuario dueño en cada uno.
 *
 * Cuando agregues módulos de negocio, sumá sus datos de demostración acá. Dos
 * reglas que no se negocian: las fechas SIEMPRE relativas a hoy —el sistema
 * tiene que verse fresco en cualquier momento del año— y distribución
 * realista, no ruido aleatorio.
 *
 * `--reset` borra todo antes. Sin el flag, no pisa una base que ya tenga datos.
 */

const log = loggerFor('seed')

const DEMO_PASSWORD = 'demo1234'

const TENANTS = [
  { slug: 'demo', name: 'Empresa Demo' },
  { slug: 'otra', name: 'Otra Empresa' },
] as const

const USERS = [
  { tenant: 'demo', email: `dueno@${APP.internalDomain}`, name: 'Dueño Demo', role: 'owner' },
  { tenant: 'otra', email: `dueno.otra@${APP.internalDomain}`, name: 'Dueña Otra', role: 'owner' },
] as const

/**
 * PGlite atiende **una sola conexión** (ADR-002). Si el servidor de desarrollo
 * tiene la base abierta y la semilla la vacía por debajo, el proceso que quedó
 * vivo lee páginas que ya no existen y falla con `could not seek to end of
 * file` — un error de Postgres que no dice nada sobre su causa real.
 *
 * Se detecta antes y se explica, en vez de dejar que aparezca en la pantalla.
 */
async function assertDevServerDown(): Promise<void> {
  if (process.env.DATABASE_DRIVER === 'postgres') return

  const url = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

  try {
    await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(1200) })
  } catch {
    return // nadie escuchando: vía libre
  }

  log.error(`Hay un servidor corriendo en ${url} con la base abierta.`)
  log.error('Paralo antes de sembrar: PGlite admite una sola conexión.')
  process.exit(1)
}

async function seedTenant(
  tx: Parameters<Parameters<typeof withSystem>[0]>[0],
  definicion: (typeof TENANTS)[number],
  passwordHash: string,
): Promise<void> {
  const [tenant] = await tx.insert(tenants).values(definicion).returning({ id: tenants.id })
  if (!tenant) throw new Error(`No se pudo crear el tenant ${definicion.slug}`)

  const creados = await tx
    .insert(roles)
    .values(
      SYSTEM_ROLES.map((rol) => ({
        tenantId: tenant.id,
        key: rol.key,
        name: rol.name,
        description: rol.description,
        permissions: [...rol.permissions],
        system: true,
      })),
    )
    .returning({ id: roles.id, key: roles.key })

  for (const definicionUsuario of USERS.filter((u) => u.tenant === definicion.slug)) {
    const rol = creados.find((r) => r.key === definicionUsuario.role)
    if (!rol) throw new Error(`Falta el rol ${definicionUsuario.role}`)

    const [usuario] = await tx
      .insert(users)
      .values({ email: definicionUsuario.email, name: definicionUsuario.name, passwordHash })
      .returning({ id: users.id })
    if (!usuario) throw new Error(`No se pudo crear ${definicionUsuario.email}`)

    await tx.insert(memberships).values({ tenantId: tenant.id, userId: usuario.id, roleId: rol.id })
  }

  log.info(`Tenant ${definicion.name} listo.`)
}

async function main(): Promise<void> {
  const reset = process.argv.includes('--reset')

  await assertDevServerDown()
  await runMigrations()

  await withSystem(async (tx) => {
    if (reset) {
      // `cascade` alcanza a todo lo que cuelga del tenant, incluidas las tablas
      // de los módulos que agregues después.
      await tx.execute(sql`truncate table ${tenants} cascade`)
      await tx.execute(sql`truncate table ${users} cascade`)
      log.info('Base vaciada.')
    }

    const existentes = await tx.select({ id: tenants.id }).from(tenants).limit(1)
    if (existentes.length > 0) {
      log.warn('La base ya tiene datos. Usá --reset para reemplazarlos.')
      return
    }

    const passwordHash = await hashPassword(DEMO_PASSWORD)
    for (const definicion of TENANTS) await seedTenant(tx, definicion, passwordHash)
  })

  log.info(`Entrá con ${USERS[0].email} y la contraseña ${DEMO_PASSWORD}.`)
  await closeDb()
}

main().catch((error: unknown) => {
  log.error('La semilla falló.', { error })
  process.exit(1)
})
