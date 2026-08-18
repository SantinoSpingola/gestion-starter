import 'server-only'
import { eq } from 'drizzle-orm'
import { users } from '@/core/db/schema'
import type { DbClient } from '@/core/db/types'
import { APP } from '@/core/config/app'
import { ALL_PERMISSIONS, type Actor } from './index'

/**
 * El actor de los procesos automáticos.
 *
 * Un webhook entrante no tiene sesión, pero igual escribe cosas: crea el
 * contacto de quien escribió por primera vez, agrega el mensaje al hilo, deja
 * entradas en el timeline. Todo eso lleva un `actorId`, y ese campo es una clave
 * foránea a `users`.
 *
 * Se podría haber inventado un UUID de relleno. No se hizo porque rompería la
 * integridad referencial y, peor, el día que alguien mire la auditoría de un
 * contacto vería un identificador que no lleva a ninguna parte. Con esto lee
 * el nombre del sistema, que es exactamente lo que pasó.
 *
 * El usuario existe uno por espacio, **no puede iniciar sesión** (`active` en
 * falso y sin contraseña) y se crea solo la primera vez que hace falta.
 */

const SYSTEM_NAME = APP.name

/**
 * El correo es único global, así que lleva el espacio adentro.
 *
 * El dominio es un identificador técnico interno, no una marca visible:
 * cambiarlo crearía un segundo usuario de sistema en cada espacio que ya tiene
 * uno creado en producción, dejando el anterior huérfano.
 */
const emailFor = (tenantId: string): string => `sistema+${tenantId}@${APP.internalDomain}`

export function isSystemUserEmail(email: string): boolean {
  return email.startsWith('sistema+') && email.endsWith(`@${APP.internalDomain}`)
}

/**
 * Devuelve el actor de sistema del espacio, creándolo si no existía.
 *
 * Corre con `withSystem`: no hay tenant declarado todavía cuando se lo llama
 * desde un webhook, que es justamente el momento en que se lo necesita.
 */
export async function systemActorFor(tx: DbClient, tenantId: string): Promise<Actor> {
  const email = emailFor(tenantId)

  const existentes = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  const existente = existentes[0]

  if (existente) return actor(existente.id, tenantId)

  const creados = await tx
    .insert(users)
    .values({ email, name: SYSTEM_NAME, active: false, passwordHash: null })
    // Dos webhooks en paralelo pueden llegar acá a la vez.
    .onConflictDoNothing({ target: users.email })
    .returning({ id: users.id })

  const creado = creados[0]
  if (creado) return actor(creado.id, tenantId)

  // Lo creó la otra ejecución mientras tanto.
  const reintento = await tx.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  const fila = reintento[0]
  if (!fila) throw new Error('No se pudo resolver el usuario de sistema')

  return actor(fila.id, tenantId)
}

function actor(userId: string, tenantId: string): Actor {
  return { userId, tenantId, roleKey: 'system', permissions: [ALL_PERMISSIONS] }
}
