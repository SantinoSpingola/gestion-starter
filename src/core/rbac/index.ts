import { forbiddenError, type Result, err, ok } from '@/core/result'
import { ALL_PERMISSIONS, type GrantedPermission, type Permission } from './permissions'

/**
 * Verificación de permisos (sección 3 del core).
 *
 * La regla de oro: **la UI oculta, el servidor prohíbe**. `can()` se usa en los
 * dos lados, pero el que manda es el del servidor. Un botón que no se renderiza
 * no protege nada: alguien puede llamar a la server action igual.
 */

export type Actor = {
  readonly userId: string
  readonly tenantId: string
  readonly roleKey: string
  readonly permissions: readonly GrantedPermission[]
}

export function can(actor: Actor | null, permission: Permission): boolean {
  if (!actor) return false
  return actor.permissions.includes(ALL_PERMISSIONS) || actor.permissions.includes(permission)
}

export function canAny(actor: Actor | null, permissions: readonly Permission[]): boolean {
  return permissions.some((p) => can(actor, p))
}

export function canAll(actor: Actor | null, permissions: readonly Permission[]): boolean {
  return permissions.every((p) => can(actor, p))
}

/**
 * Guarda para casos de uso. Devuelve un `Result` en vez de lanzar, porque la
 * falta de permiso es un desenlace previsible del negocio, no un accidente.
 */
export function requirePermission(actor: Actor | null, permission: Permission): Result<Actor> {
  if (!actor) {
    return err(forbiddenError('no_session', 'Necesitás iniciar sesión para hacer esto'))
  }
  if (!can(actor, permission)) {
    return err(
      forbiddenError('missing_permission', 'No tenés permiso para hacer esto', {
        fields: { permission },
      }),
    )
  }
  return ok(actor)
}

export {
  ALL,
  ALL_PERMISSIONS,
  PERMISSIONS,
  PERMISSION_GROUPS,
  parsePermissions,
  type GrantedPermission,
  type Permission,
  type PermissionGroup,
} from './permissions'
export { SYSTEM_ROLES, type SystemRole } from './roles'
