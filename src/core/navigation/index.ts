import type { IconName } from '@/core/ui/icons'
import type { Permission } from '@/core/rbac/permissions'

/**
 * Registro de navegación (extension point 5).
 *
 * Cada módulo declara sus entradas; el sidebar y el command palette se arman
 * solos a partir de esa declaración. Agregar un módulo **nunca** implica editar
 * el sidebar, que es justamente el archivo que en todo CRM termina siendo un
 * nudo que toca todo el mundo.
 *
 * El core define la forma pero no conoce ningún módulo: la composición ocurre en
 * `app/navigation.ts`, que sí puede importar los `index.ts` de los módulos.
 */

export type NavItem = {
  /** Estable: se usa como clave de React y como id del comando. */
  id: string
  label: string
  href: string
  icon: IconName
  /** Sin este permiso, la entrada no se renderiza (ni deshabilitada). */
  permission?: Permission
  /** Contador a la derecha del label. Se resuelve en el servidor. */
  badge?: 'unassigned' | 'overdue' | 'failed-events'
  /** Marca activo también en las rutas hijas. Default: `true`. */
  matchNested?: boolean
}

export type NavGroup = {
  id: string
  /** Label de 10px en mayúsculas. Nulo para el primer grupo, que no lleva título. */
  label: string | null
  order: number
  items: readonly NavItem[]
}

export type Command = {
  id: string
  label: string
  /** Sinónimos para que la búsqueda encuentre "alta" escribiendo "nuevo". */
  keywords?: readonly string[]
  icon: IconName
  href: string
  permission?: Permission
  group: 'Ir a' | 'Crear' | 'Acciones'
}

export type ModuleNavigation = {
  groups: readonly NavGroup[]
  commands: readonly Command[]
}

/** Junta las declaraciones de todos los módulos en un menú ordenado. */
export function composeNavigation(modules: readonly ModuleNavigation[]): {
  groups: NavGroup[]
  commands: Command[]
} {
  const byId = new Map<string, NavGroup>()

  for (const declaration of modules) {
    for (const group of declaration.groups) {
      const existing = byId.get(group.id)
      // Dos módulos pueden aportar entradas al mismo grupo: se fusionan en vez
      // de que el último gane en silencio.
      byId.set(
        group.id,
        existing
          ? { ...existing, items: [...existing.items, ...group.items] }
          : { ...group, items: [...group.items] },
      )
    }
  }

  return {
    groups: [...byId.values()].sort((a, b) => a.order - b.order),
    commands: modules.flatMap((m) => [...m.commands]),
  }
}

/** Filtra el menú según lo que la persona puede hacer. La UI oculta; el servidor prohíbe. */
export function visibleFor(
  groups: readonly NavGroup[],
  allowed: (permission: Permission) => boolean,
): NavGroup[] {
  return groups
    .map((group) => ({ ...group, items: group.items.filter((i) => !i.permission || allowed(i.permission)) }))
    .filter((group) => group.items.length > 0)
}
