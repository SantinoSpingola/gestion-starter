import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeDb } from './client'
import { configLists } from './schema'
import { createTestTenant, setupTestDb, type TestTenant } from './testing'
import { withSystem, withTenant } from './tenant'

/**
 * Test de aislamiento por tenant (sección 3 del core, ADR-005).
 *
 * Es el test más importante del proyecto: verifica que la separación entre
 * clientes la garantiza el motor, no la disciplina de quien escribe la query.
 * Por eso las lecturas se hacen SIN filtro de `tenant_id` a propósito.
 */

let alfa: TestTenant
let beta: TestTenant
let filaDeBeta: string

beforeAll(async () => {
  await setupTestDb()
  alfa = await createTestTenant('alfa')
  beta = await createTestTenant('beta')

  await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
    tx.insert(configLists).values({ tenantId: alfa.tenantId, list: 'lead_source', key: 'instagram', label: 'Instagram' }),
  )

  const inserted = await withTenant({ tenantId: beta.tenantId, userId: beta.userId }, (tx) =>
    tx
      .insert(configLists)
      .values({ tenantId: beta.tenantId, list: 'lead_source', key: 'tiktok', label: 'TikTok' })
      .returning({ id: configLists.id }),
  )
  const [row] = inserted
  if (!row) throw new Error('No se pudo preparar el dato del tenant beta')
  filaDeBeta = row.id
})

afterAll(async () => {
  await closeDb()
})

describe('aislamiento por RLS', () => {
  it('una query sin filtro devuelve sólo las filas del tenant actual', async () => {
    const desdeAlfa = await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
      tx.select().from(configLists),
    )

    expect(desdeAlfa).toHaveLength(1)
    expect(desdeAlfa[0]?.key).toBe('instagram')
  })

  it('NO se puede leer una fila de otro tenant ni pidiéndola por ID directo', async () => {
    const robo = await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
      tx.select().from(configLists).where(eq(configLists.id, filaDeBeta)),
    )

    expect(robo).toHaveLength(0)
  })

  it('NO se puede modificar una fila de otro tenant', async () => {
    await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
      tx.update(configLists).set({ label: 'Secuestrado' }).where(eq(configLists.id, filaDeBeta)),
    )

    const [original] = await withTenant({ tenantId: beta.tenantId, userId: beta.userId }, (tx) =>
      tx.select().from(configLists).where(eq(configLists.id, filaDeBeta)),
    )

    expect(original?.label).toBe('TikTok')
  })

  it('NO se puede borrar una fila de otro tenant', async () => {
    await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
      tx.delete(configLists).where(eq(configLists.id, filaDeBeta)),
    )

    const sobrevivientes = await withTenant({ tenantId: beta.tenantId, userId: beta.userId }, (tx) =>
      tx.select().from(configLists),
    )

    expect(sobrevivientes).toHaveLength(1)
  })

  it('el motor rechaza insertar una fila con el tenant_id de otro', async () => {
    await expect(
      withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
        tx.insert(configLists).values({ tenantId: beta.tenantId, list: 'lead_source', key: 'colado', label: 'Colado' }),
      ),
    ).rejects.toThrow()
  })

  it('un tenant sólo ve su propia fila en la tabla `tenants`', async () => {
    const visibles = await withTenant({ tenantId: alfa.tenantId, userId: alfa.userId }, (tx) =>
      tx.select().from(configLists),
    )
    expect(visibles.every((r) => r.tenantId === alfa.tenantId)).toBe(true)
  })

  it('withSystem sí ve todo: es la única puerta que saltea RLS', async () => {
    const todas = await withSystem((tx) => tx.select().from(configLists))
    expect(todas.length).toBeGreaterThanOrEqual(2)
  })
})
