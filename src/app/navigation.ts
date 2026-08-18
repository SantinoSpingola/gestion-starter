import { composeNavigation, type ModuleNavigation } from '@/core/navigation'

/**
 * Composición de la navegación.
 *
 * Éste es el único archivo que conoce la lista de módulos, y es de `app/` —
 * la capa que compone. Sumar un módulo es agregar una línea acá y nada más:
 * el sidebar, el command palette y los permisos salen de la declaración del
 * propio módulo.
 *
 * El kit arranca sin módulos de negocio. Cuando escribas el primero, exportá
 * su `ModuleNavigation` desde su `index.ts` y agregalo al arreglo de abajo.
 */

/** Lo que aporta la plataforma misma, que no es de ningún módulo de negocio. */
const platformNavigation: ModuleNavigation = {
  groups: [
    {
      id: 'administracion',
      label: 'Administración',
      order: 90,
      items: [
        {
          id: 'eventos',
          label: 'Eventos',
          href: '/administracion/eventos',
          icon: 'activity',
          permission: 'eventos:ver',
          badge: 'failed-events',
        },
      ],
    },
  ],
  commands: [
    {
      id: 'eventos.ir',
      label: 'Eventos del sistema',
      keywords: ['bus', 'fallidos', 'cola', 'reintentos'],
      icon: 'activity',
      href: '/administracion/eventos',
      permission: 'eventos:ver',
      group: 'Ir a',
    },
  ],
}

export const { groups: NAV_GROUPS, commands: COMMANDS } = composeNavigation([platformNavigation])
