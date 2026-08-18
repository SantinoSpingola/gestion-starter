import { ALL_PERMISSIONS, type GrantedPermission } from './permissions'

/**
 * Roles predefinidos que crea el seed en cada tenant.
 *
 * Son `system: true`: no se pueden borrar (romperían las membresías existentes)
 * pero sí duplicar y editar desde la pantalla de roles. Los tres cubren la forma
 * habitual de un equipo chico: quien es dueño, quien coordina y quien ejecuta.
 */

export type SystemRole = {
  readonly key: string
  readonly name: string
  readonly description: string
  readonly permissions: readonly GrantedPermission[]
}

export const SYSTEM_ROLES: readonly SystemRole[] = [
  {
    key: 'owner',
    name: 'Dueño',
    description: 'Acceso total, incluido lo que se agregue en el futuro.',
    permissions: [ALL_PERMISSIONS],
  },
  {
    key: 'lead',
    name: 'Responsable',
    description: 'Ve el trabajo de todo el equipo y configura el proceso.',
    permissions: ['clientes:ver', 'clientes:crear', 'clientes:editar', 'configuracion:ver', 'auditoria:ver', 'eventos:ver'],
  },
  {
    key: 'member',
    name: 'Integrante',
    description: 'Trabaja lo suyo. Sin acceso a configuración.',
    permissions: ['clientes:ver', 'clientes:crear', 'clientes:editar'],
  },
]
