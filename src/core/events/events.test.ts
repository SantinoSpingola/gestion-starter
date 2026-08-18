import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { closeDb } from '@/core/db/client'
import type { DbClient } from '@/core/db/types'
import { domainEvents, eventHandled } from '@/core/db/schema'
import { withSystem, withTenant } from '@/core/db/tenant'
import { createTestTenant, setupTestDb, truncateAll, type TestTenant } from '@/core/db/testing'
import { unwrap } from '@/core/result'
import { clearHandlers, dispatchPending, listFailed, publish, registerHandler, retryFailed } from './index'
import { defineEvent, MAX_ATTEMPTS, nextRetryAt } from './types'

const contactCreated = defineEvent(
  'contact.created',
  'contact',
  z.object({ contactId: z.string().uuid(), name: z.string().min(1) }),
)

let tenant: TestTenant
let otro: TestTenant

beforeAll(async () => {
  await setupTestDb()
  tenant = await createTestTenant('bus')
  otro = await createTestTenant('bus-otro')
})

afterEach(() => {
  clearHandlers()
  vi.useRealTimers()
})

afterAll(async () => {
  await closeDb()
})

async function publicar(target = tenant, name = 'Lucía Ferrari'): Promise<string> {
  return withTenant({ tenantId: target.tenantId, userId: target.userId }, async (tx) => {
    const contactId = crypto.randomUUID()
    const result = await publish(tx, contactCreated, {
      tenantId: target.tenantId,
      aggregateId: contactId,
      payload: { contactId, name },
      actorId: target.userId,
    })
    return unwrap(result).id
  })
}

describe('publicación', () => {
  it('rechaza un payload que no cumple el contrato del evento', async () => {
    const result = await withTenant({ tenantId: tenant.tenantId, userId: tenant.userId }, (tx) =>
      publish(tx, contactCreated, {
        tenantId: tenant.tenantId,
        aggregateId: crypto.randomUUID(),
        // @ts-expect-error el test verifica justamente que el tipo y el runtime coinciden
        payload: { contactId: 'no-es-un-uuid' },
      }),
    )

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('event_payload_invalid')
  })

  it('el evento viaja en la misma transacción que la mutación: si hay rollback, no queda', async () => {
    const antes = await withSystem((tx) => tx.select().from(domainEvents))

    await expect(
      withTenant({ tenantId: tenant.tenantId, userId: tenant.userId }, async (tx) => {
        const contactId = crypto.randomUUID()
        await publish(tx, contactCreated, {
          tenantId: tenant.tenantId,
          aggregateId: contactId,
          payload: { contactId, name: 'Se va a caer' },
        })
        throw new Error('fallo de negocio después de publicar')
      }),
    ).rejects.toThrow('fallo de negocio')

    const despues = await withSystem((tx) => tx.select().from(domainEvents))
    expect(despues).toHaveLength(antes.length)
  })
})

describe('entrega', () => {
  it('entrega el evento a los handlers suscriptos y marca el evento como hecho', async () => {
    const recibidos: string[] = []
    registerHandler({
      name: 'test.recolector',
      events: ['contact.created'],
      handle: async (event) => {
        recibidos.push(event.type)
      },
    })

    const eventId = await publicar()
    const report = await dispatchPending()

    expect(recibidos).toEqual(['contact.created'])
    expect(report.succeeded).toBeGreaterThanOrEqual(1)

    const [row] = await withSystem((tx) => tx.select().from(domainEvents).where(eq(domainEvents.id, eventId)))
    expect(row?.status).toBe('done')
  })

  it('no entrega un evento a un handler que no lo escucha', async () => {
    let llamado = false
    registerHandler({
      name: 'test.otro-tipo',
      events: ['deal.won'],
      handle: async () => {
        llamado = true
      },
    })

    await publicar()
    await dispatchPending()

    expect(llamado).toBe(false)
  })

  it('el handler corre con el tenant del evento ya seteado', async () => {
    let tenantVisto: string | null = null
    registerHandler({
      name: 'test.tenant',
      events: ['contact.created'],
      handle: async (event) => {
        tenantVisto = event.tenantId
      },
    })

    await publicar(otro)
    await dispatchPending()

    expect(tenantVisto).toBe(otro.tenantId)
  })
})

describe('idempotencia', () => {
  it('NO vuelve a ejecutar un handler que ya terminó bien, aunque se despache de nuevo', async () => {
    let ejecuciones = 0
    registerHandler({
      name: 'test.contador',
      events: ['contact.created'],
      handle: async () => {
        ejecuciones++
      },
    })

    await publicar()
    await dispatchPending()
    await dispatchPending()
    await dispatchPending()

    expect(ejecuciones).toBe(1)
  })

  it('un handler nuevo sí procesa los eventos que quedaron sin escuchar', async () => {
    await truncateAll()
    tenant = await createTestTenant('bus-tardio')

    // Nadie escucha: el evento se marca como hecho pero queda en la tabla.
    await publicar()
    await dispatchPending()

    // Ahora aparece el handler y se reabre el evento manualmente.
    let procesados = 0
    registerHandler({
      name: 'test.tardio',
      events: ['contact.created'],
      handle: async () => {
        procesados++
      },
    })

    await withSystem((tx) => tx.update(domainEvents).set({ status: 'pending' }))
    await dispatchPending()

    expect(procesados).toBe(1)
  })
})

describe('reintentos y cola de fallidos', () => {
  it('reintenta con backoff creciente y no antes de tiempo', () => {
    const base = new Date('2026-03-15T12:00:00Z')
    expect(nextRetryAt(1, base)?.toISOString()).toBe('2026-03-15T12:05:00.000Z')
    expect(nextRetryAt(2, base)?.toISOString()).toBe('2026-03-15T12:25:00.000Z')
    // Agotados los intentos, no hay próxima fecha: cae a la cola de fallidos.
    expect(nextRetryAt(MAX_ATTEMPTS, base)).toBeNull()
  })

  it('un handler que falla no deja su trabajo aplicado a medias', async () => {
    await truncateAll()
    tenant = await createTestTenant('bus-fallo')

    registerHandler({
      name: 'test.escribe-y-falla',
      events: ['contact.created'],
      handle: async (event, { tx }) => {
        // Escribe algo y después revienta: la transacción del handler se
        // revierte entera, incluida su marca de "hecho".
        await (tx as DbClient)
          .insert(domainEvents)
          .values({
            tenantId: event.tenantId,
            type: 'efecto.colateral',
            aggregateType: 'test',
            aggregateId: crypto.randomUUID(),
            payload: {},
          })
        throw new Error('explotó a mitad de camino')
      },
    })

    await publicar()
    await dispatchPending()

    const colaterales = await withSystem((tx) =>
      tx.select().from(domainEvents).where(eq(domainEvents.type, 'efecto.colateral')),
    )
    expect(colaterales).toHaveLength(0)
  })

  it('tras agotar los reintentos el handler cae a la cola de fallidos y se ve en la UI', async () => {
    await truncateAll()
    tenant = await createTestTenant('bus-agotado')

    registerHandler({
      name: 'test.siempre-falla',
      events: ['contact.created'],
      handle: async () => {
        throw new Error('el proveedor externo no responde')
      },
    })

    await publicar()

    // Cada corrida avanza un intento; se simula el paso del tiempo para no
    // esperar el backoff real.
    let cursor = new Date()
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await dispatchPending({ now: cursor })
      cursor = new Date(cursor.getTime() + 24 * 60 * 60_000)
    }

    const fallidos = await listFailed(tenant.tenantId)
    expect(fallidos).toHaveLength(1)
    expect(fallidos[0]?.handlerName).toBe('test.siempre-falla')
    expect(fallidos[0]?.attempts).toBe(MAX_ATTEMPTS)
    expect(fallidos[0]?.lastError).toContain('el proveedor externo no responde')

    const [evento] = await withSystem((tx) => tx.select().from(domainEvents).where(eq(domainEvents.type, 'contact.created')))
    expect(evento?.status).toBe('failed')
  })

  it('se puede reintentar un fallido desde la UI y termina bien', async () => {
    await truncateAll()
    tenant = await createTestTenant('bus-recuperado')

    let debeFallar = true
    registerHandler({
      name: 'test.se-recupera',
      events: ['contact.created'],
      handle: async () => {
        if (debeFallar) throw new Error('caído')
      },
    })

    const eventId = await publicar()

    let cursor = new Date()
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await dispatchPending({ now: cursor })
      cursor = new Date(cursor.getTime() + 24 * 60 * 60_000)
    }
    expect(await listFailed(tenant.tenantId)).toHaveLength(1)

    debeFallar = false
    await retryFailed(tenant.tenantId, eventId, 'test.se-recupera')
    await dispatchPending()

    expect(await listFailed(tenant.tenantId)).toHaveLength(0)
    const [marca] = await withSystem((tx) => tx.select().from(eventHandled).where(eq(eventHandled.eventId, eventId)))
    expect(marca?.status).toBe('done')
  })

  it('la cola de fallidos respeta el aislamiento por tenant', async () => {
    await truncateAll()
    tenant = await createTestTenant('bus-a')
    otro = await createTestTenant('bus-b')

    registerHandler({
      name: 'test.falla-siempre-2',
      events: ['contact.created'],
      handle: async () => {
        throw new Error('nope')
      },
    })

    await publicar(tenant)

    let cursor = new Date()
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await dispatchPending({ now: cursor })
      cursor = new Date(cursor.getTime() + 24 * 60 * 60_000)
    }

    expect(await listFailed(tenant.tenantId)).toHaveLength(1)
    expect(await listFailed(otro.tenantId)).toHaveLength(0)
  })
})
