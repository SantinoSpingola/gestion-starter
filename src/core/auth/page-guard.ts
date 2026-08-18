import { redirect } from 'next/navigation'
import { getSession, type Session } from './index'
import { canAll, canAny } from '@/core/rbac'
import type { Permission } from '@/core/rbac/permissions'

/**
 * Guardia de pantalla.
 *
 * Reemplaza el `getSession() → if (!session) redirect → if (!can) redirect` que
 * se repetía al tope de cada página protegida. Con siete pantallas ya era una
 * copia por archivo, y cada copia es una oportunidad de olvidarse la segunda
 * mitad — que es justo la que importa.
 *
 * **No es la seguridad**, es la puerta de calle. Cada caso de uso vuelve a
 * verificar el permiso del lado del servidor: si esta función desapareciera, no
 * se filtraría un dato, sólo se vería una pantalla vacía.
 */

type GuardOptions = {
  /** Hace falta tener todos. */
  requireAll?: readonly Permission[]
  /** Alcanza con uno. Para pantallas que combinan dos módulos. */
  requireAny?: readonly Permission[]
  /** A dónde mandar a quien no tiene permiso. Default: la pantalla de sin acceso. */
  fallback?: string
}

/**
 * Destino de quien no tiene permiso.
 *
 * Es una pantalla terminal a propósito: si acá apuntara a una sección con
 * permiso propio, alguien sin ningún permiso rebotaría entre redirects.
 */
const DEFAULT_FALLBACK = '/sin-acceso'

export async function requirePage(options: GuardOptions | Permission = {}): Promise<Session> {
  const config: GuardOptions = typeof options === 'string' ? { requireAll: [options] } : options

  const session = await getSession()
  if (!session) redirect('/login')

  const allowed =
    canAll(session.actor, config.requireAll ?? []) && (config.requireAny === undefined || canAny(session.actor, config.requireAny))

  if (!allowed) redirect(config.fallback ?? DEFAULT_FALLBACK)

  return session
}
