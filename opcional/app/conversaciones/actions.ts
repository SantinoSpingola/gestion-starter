'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireSession } from '@/core/auth'
import { type ConversationStatus, inboxModule } from '@/modules/inbox'

/**
 * Acciones del contact center.
 *
 * Ninguna verifica permisos por su cuenta: eso lo hace el caso de uso, que es
 * el que manda. Una server action es un endpoint y alguien puede llamarla sin
 * pasar por la pantalla.
 */

export type ActionResult = { ok: true } | { ok: false; message: string }

async function actor() {
  const session = await requireSession()
  if (!session.ok) redirect('/login')
  return session.value.actor
}

export async function sendMessageAction(conversationId: string, body: string): Promise<ActionResult> {
  const result = await inboxModule.send(await actor(), { conversationId, body })
  if (!result.ok) return { ok: false, message: result.error.message }

  revalidatePath('/conversaciones')
  return { ok: true }
}

export async function assignAction(conversationId: string, assigneeId: string | null): Promise<ActionResult> {
  const result = await inboxModule.assign(await actor(), { conversationId, assigneeId })
  if (!result.ok) return { ok: false, message: result.error.message }

  revalidatePath('/conversaciones')
  return { ok: true }
}

export async function setStatusAction(conversationId: string, status: ConversationStatus): Promise<ActionResult> {
  const result = await inboxModule.setStatus(await actor(), { conversationId, status })
  if (!result.ok) return { ok: false, message: result.error.message }

  revalidatePath('/conversaciones')
  return { ok: true }
}

/** Al abrir un hilo se pone en cero el contador de no leídos. */
export async function markReadAction(conversationId: string): Promise<void> {
  await inboxModule.markRead(await actor(), conversationId)
  revalidatePath('/conversaciones')
}
