/**
 * Catálogo de permisos `recurso:accion` (sección 3 del core).
 *
 * El catálogo vive en código porque la UI de roles necesita saber qué permisos
 * EXISTEN para dibujar la matriz de checkboxes. Qué permisos tiene cada rol, en
 * cambio, es data editable: esa es la parte que el negocio cambia solo (P7).
 *
 * Un módulo nuevo agrega su bloque acá y aparece solo en la pantalla de roles.
 */

export const PERMISSIONS = {
  // Reemplazá esto por los recursos de tu sistema. Cada clave nueva queda
  // tipada al instante en `can()`, en `requirePermission()`, en las
  // declaraciones de navegación y en la pantalla de roles.
  clientes: {
    ver: 'Ver los clientes',
    crear: 'Crear clientes',
    editar: 'Editar clientes',
    eliminar: 'Eliminar clientes',
  },
  configuracion: {
    ver: 'Ver la configuración',
    editar: 'Editar la configuración del espacio',
    usuarios: 'Administrar usuarios e invitaciones',
    roles: 'Administrar roles y permisos',
  },
  auditoria: {
    ver: 'Ver el registro de auditoría',
  },
  eventos: {
    ver: 'Ver la cola de eventos del sistema',
    reintentar: 'Reintentar eventos fallidos',
  },
} as const satisfies Record<string, Record<string, string>>

export type PermissionGroup = keyof typeof PERMISSIONS

/** `'contactos:ver' | 'contactos:crear' | …` — el conjunto completo, tipado. */
export type Permission = {
  [G in PermissionGroup]: `${G}:${Extract<keyof (typeof PERMISSIONS)[G], string>}`
}[PermissionGroup]

/** Comodín: todo permiso presente y futuro. Reservado al rol dueño. */
export const ALL_PERMISSIONS = '*' as const
export type GrantedPermission = Permission | typeof ALL_PERMISSIONS

export const ALL: Permission[] = Object.entries(PERMISSIONS).flatMap(([group, actions]) =>
  Object.keys(actions).map((action) => `${group}:${action}` as Permission),
)

const GROUP_LABELS: Record<PermissionGroup, string> = {
  clientes: 'Clientes',
  configuracion: 'Configuración',
  auditoria: 'Auditoría',
  eventos: 'Eventos del sistema',
}

/** Etiquetas para la pantalla de roles, agrupadas por módulo. */
export const PERMISSION_GROUPS: { group: PermissionGroup; label: string; items: { key: Permission; label: string }[] }[] =
  (Object.keys(PERMISSIONS) as PermissionGroup[]).map((group) => ({
    group,
    label: GROUP_LABELS[group],
    items: Object.entries(PERMISSIONS[group]).map(([action, label]) => ({
      key: `${group}:${action}` as Permission,
      label: label as string,
    })),
  }))

function isPermission(value: string): value is Permission {
  return (ALL as string[]).includes(value)
}

export function parsePermissions(values: readonly string[]): GrantedPermission[] {
  return values.filter((v): v is GrantedPermission => v === ALL_PERMISSIONS || isPermission(v))
}
