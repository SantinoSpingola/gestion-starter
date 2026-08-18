import { describe, expect, it } from 'vitest'
import { hashPassword, verifyPassword } from '@/core/auth/password'
import {
  ALL,
  ALL_PERMISSIONS,
  PERMISSION_GROUPS,
  SYSTEM_ROLES,
  can,
  canAll,
  canAny,
  parsePermissions,
  requirePermission,
} from './index'
import type { Actor } from './index'

const actor = (permissions: string[]): Actor => ({
  userId: 'u1',
  tenantId: 't1',
  roleKey: 'test',
  permissions: parsePermissions(permissions),
})

describe('permisos', () => {
  it('concede exactamente lo que el rol tiene', () => {
    const integrante = actor(['clientes:ver', 'clientes:crear'])
    expect(can(integrante, 'clientes:ver')).toBe(true)
    expect(can(integrante, 'clientes:eliminar')).toBe(false)
    expect(can(integrante, 'configuracion:roles')).toBe(false)
  })

  it('el comodín concede también los permisos que todavía no existen', () => {
    expect(can(actor([ALL_PERMISSIONS]), 'auditoria:ver')).toBe(true)
    expect(can(actor([ALL_PERMISSIONS]), 'eventos:reintentar')).toBe(true)
  })

  it('sin sesión no se concede nada', () => {
    expect(can(null, 'clientes:ver')).toBe(false)
    expect(canAny(null, ['clientes:ver'])).toBe(false)
  })

  it('descarta permisos inventados en vez de aceptarlos', () => {
    const colado = actor(['clientes:ver', 'clientes:hackear', 'inventado:total'])
    expect(colado.permissions).toEqual(['clientes:ver'])
  })

  it('canAny y canAll se comportan como dice su nombre', () => {
    const a = actor(['clientes:ver'])
    expect(canAny(a, ['clientes:ver', 'clientes:eliminar'])).toBe(true)
    expect(canAll(a, ['clientes:ver', 'clientes:eliminar'])).toBe(false)
  })

  it('requirePermission devuelve un error tipado, no una excepción', () => {
    const denegado = requirePermission(actor(['clientes:ver']), 'clientes:eliminar')
    expect(denegado.ok).toBe(false)
    if (!denegado.ok) {
      expect(denegado.error.kind).toBe('forbidden')
      expect(denegado.error.code).toBe('missing_permission')
    }

    expect(requirePermission(actor([ALL_PERMISSIONS]), 'clientes:eliminar').ok).toBe(true)
    expect(requirePermission(null, 'clientes:ver').ok).toBe(false)
  })
})

describe('catálogo de permisos', () => {
  it('todo permiso del catálogo aparece en la matriz de la pantalla de roles', () => {
    const enLaMatriz = PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key))
    expect(new Set(enLaMatriz)).toEqual(new Set(ALL))
  })

  it('los roles del sistema sólo declaran permisos que existen', () => {
    for (const role of SYSTEM_ROLES) {
      expect(parsePermissions(role.permissions)).toHaveLength(role.permissions.length)
    }
  })

  it('el integrante no puede configurar ni auditar', () => {
    const member = SYSTEM_ROLES.find((r) => r.key === 'member')
    expect(member).toBeDefined()
    const a = actor([...(member?.permissions ?? [])])
    expect(can(a, 'clientes:ver')).toBe(true)
    expect(can(a, 'configuracion:roles')).toBe(false)
    expect(can(a, 'auditoria:ver')).toBe(false)
  })
})

describe('contraseñas', () => {
  it('el hash no contiene la contraseña y cambia en cada alta', async () => {
    const uno = await hashPassword('demo1234')
    const dos = await hashPassword('demo1234')
    expect(uno).not.toContain('demo1234')
    expect(uno).not.toBe(dos) // sal distinta
    expect(uno.startsWith('scrypt$')).toBe(true)
  })

  it('verifica la correcta y rechaza la incorrecta', async () => {
    const hash = await hashPassword('demo1234')
    expect(await verifyPassword('demo1234', hash)).toBe(true)
    expect(await verifyPassword('demo1235', hash)).toBe(false)
    expect(await verifyPassword('', hash)).toBe(false)
  })

  it('devuelve false —y no lanza— ante un hash ausente o corrupto', async () => {
    expect(await verifyPassword('demo1234', null)).toBe(false)
    expect(await verifyPassword('demo1234', 'basura')).toBe(false)
    expect(await verifyPassword('demo1234', 'scrypt$a$b$c$d$e')).toBe(false)
  })

  it('rechaza contraseñas demasiado cortas al momento de crearlas', async () => {
    await expect(hashPassword('corta')).rejects.toThrow()
  })
})
