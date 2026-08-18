import 'server-only'
import { and, eq } from 'drizzle-orm'
import { cache } from 'react'
import { memberships, roles, tenants, users } from '@/core/db/schema'
import { withSystem } from '@/core/db/tenant'
import { loggerFor } from '@/core/logger'
import { type Actor, parsePermissions } from '@/core/rbac'
import { type Result, err, ok, unauthorizedError } from '@/core/result'
import { verifyPassword } from './password'
import { clearSessionCookie, readSessionCookie, setSessionCookie } from './session'

/**
 * Identidad y sesión.
 *
 * El resto del sistema nunca conoce al proveedor: pide `getSession()` y listo.
 * Cambiar a Supabase Auth, Clerk o WorkOS es escribir otro `authenticate`
 * (ADR-003).
 */

const log = loggerFor('auth')

export type Session = {
  readonly actor: Actor
  readonly user: { id: string; name: string; email: string; avatarUrl: string | null; timeZone: string }
  readonly tenant: { id: string; name: string; slug: string; timeZone: string; logoUrl: string | null }
  readonly role: { key: string; name: string }
}

/**
 * La sesión se resuelve una sola vez por request: `cache` de React memoiza
 * dentro del render, así que layout, página y server actions comparten la misma
 * consulta en vez de repetirla cinco veces.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const claims = await readSessionCookie()
  if (!claims) return null
  return loadSession(claims.userId, claims.tenantId)
})

/**
 * Carga la sesión con `withSystem` a propósito: para saber a qué tenant
 * pertenece el usuario hay que consultar ANTES de poder acotar por tenant. Es
 * uno de los pocos usos legítimos de la puerta que saltea RLS (ADR-005).
 */
async function loadSession(userId: string, tenantId: string): Promise<Session | null> {
  const [row] = await withSystem((tx) =>
    tx
      .select({
        userId: users.id,
        userName: users.name,
        email: users.email,
        avatarUrl: users.avatarUrl,
        userTimeZone: users.timeZone,
        userActive: users.active,
        tenantId: tenants.id,
        tenantName: tenants.name,
        tenantSlug: tenants.slug,
        tenantTimeZone: tenants.timeZone,
        tenantLogo: tenants.logoUrl,
        tenantActive: tenants.active,
        roleKey: roles.key,
        roleName: roles.name,
        permissions: roles.permissions,
        membershipActive: memberships.active,
      })
      .from(memberships)
      .innerJoin(users, eq(users.id, memberships.userId))
      .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
      .innerJoin(roles, eq(roles.id, memberships.roleId))
      .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
      .limit(1),
  )

  if (!row || !row.userActive || !row.tenantActive || !row.membershipActive) return null

  return {
    actor: {
      userId: row.userId,
      tenantId: row.tenantId,
      roleKey: row.roleKey,
      permissions: parsePermissions(row.permissions),
    },
    user: {
      id: row.userId,
      name: row.userName,
      email: row.email,
      avatarUrl: row.avatarUrl,
      timeZone: row.userTimeZone,
    },
    tenant: {
      id: row.tenantId,
      name: row.tenantName,
      slug: row.tenantSlug,
      timeZone: row.tenantTimeZone,
      logoUrl: row.tenantLogo,
    },
    role: { key: row.roleKey, name: row.roleName },
  }
}

/** Para páginas y acciones que exigen sesión. Devuelve `Result`, no lanza. */
export async function requireSession(): Promise<Result<Session>> {
  const session = await getSession()
  return session ? ok(session) : err(unauthorizedError('no_session', 'Necesitás iniciar sesión'))
}

export type Credentials = { email: string; password: string }

/**
 * Verifica credenciales y abre la sesión.
 *
 * El mensaje de error es el mismo para "el usuario no existe" y "la contraseña
 * es incorrecta": distinguirlos le confirmaría a quien ataca qué correos están
 * dados de alta. Y se verifica el hash aunque el usuario no exista, para que el
 * tiempo de respuesta tampoco lo delate.
 */
export async function authenticate(credentials: Credentials): Promise<Result<Session>> {
  const email = credentials.email.trim().toLowerCase()

  const [user] = await withSystem((tx) =>
    tx
      .select({ id: users.id, passwordHash: users.passwordHash, active: users.active })
      .from(users)
      .where(eq(users.email, email))
      .limit(1),
  )

  const valid = await verifyPassword(credentials.password, user?.passwordHash ?? null)
  const invalid = err(unauthorizedError('invalid_credentials', 'El correo o la contraseña no son correctos'))

  if (!user || !user.active || !valid) {
    log.warn('Intento de acceso fallido', { email })
    return invalid
  }

  const [membership] = await withSystem((tx) =>
    tx
      .select({ tenantId: memberships.tenantId })
      .from(memberships)
      .where(and(eq(memberships.userId, user.id), eq(memberships.active, true)))
      .limit(1),
  )

  if (!membership) {
    return err(unauthorizedError('no_membership', 'Tu usuario no está asociado a ningún espacio de trabajo'))
  }

  const session = await loadSession(user.id, membership.tenantId)
  if (!session) return invalid

  await setSessionCookie({ userId: user.id, tenantId: membership.tenantId })
  await withSystem((tx) => tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id)))

  log.info('Sesión iniciada', { userId: user.id, tenantId: membership.tenantId })
  return ok(session)
}

export async function signOut(): Promise<void> {
  await clearSessionCookie()
}

export { hashPassword, verifyPassword } from './password'
export { SESSION_COOKIE, readSessionToken, type SessionClaims } from './session'
