'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireSession } from '@/core/auth'
import { dispatchPending, retryFailed } from '@/core/events'
import { can } from '@/core/rbac'

const PATH = '/administracion/eventos'

/** Devuelve un handler agotado a la cola y lo corre de inmediato. */
export async function retryHandlerAction(eventId: string, handlerName: string): Promise<void> {
  const session = await requireSession()
  if (!session.ok) redirect('/login')
  if (!can(session.value.actor, 'eventos:reintentar')) redirect(PATH)

  await retryFailed(session.value.actor.tenantId, eventId, handlerName)
  await dispatchPending({ limit: 50 })

  revalidatePath(PATH)
}

/**
 * Corre el despachador a mano.
 *
 * En producción esto lo hace el cron; el botón existe para no tener que
 * esperarlo cuando se está mirando la pantalla.
 */
export async function dispatchNowAction(): Promise<void> {
  const session = await requireSession()
  if (!session.ok) redirect('/login')
  if (!can(session.value.actor, 'eventos:reintentar')) redirect(PATH)

  await dispatchPending({ limit: 100 })
  revalidatePath(PATH)
}
