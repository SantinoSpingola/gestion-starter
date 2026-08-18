import { withTenant } from '@/core/db/tenant'
import { type Actor, requirePermission } from '@/core/rbac'
import { type Result, notFoundError, err, ok } from '@/core/result'
import { sortInbox } from '../domain/conversation'
import type {
  Channel,
  ConversationListItem,
  ConversationRecord,
  Directory,
  InboxFilters,
  InboxRepository,
  MessageRecord,
} from './repository'

export type Deps = { repository: InboxRepository; directory: Directory }

/** Cuántos mensajes se traen al abrir un hilo. Alcanza para ponerse al día. */
const HISTORY_LIMIT = 200

export type Inbox = {
  conversations: ConversationListItem[]
  pending: number
  channels: Channel[]
}

/**
 * La bandeja.
 *
 * El orden final lo pone el dominio y no el `ORDER BY`: es una cola de trabajo
 * —primero quien más espera— y esa regla tiene que estar donde se pueda probar,
 * no dentro de una consulta.
 */
export function listInbox(deps: Deps) {
  return async (actor: Actor, filters: InboxFilters = {}): Promise<Result<Inbox>> => {
    const allowed = requirePermission(actor, 'inbox:ver')
    if (!allowed.ok) return allowed

    const { rows, pending, channels } = await withTenant(
      { tenantId: actor.tenantId, userId: actor.userId },
      async (tx) => ({
        rows: await deps.repository.listConversations(tx, filters),
        pending: await deps.repository.countPending(tx),
        channels: await deps.repository.listChannels(tx),
      }),
    )

    const contactos = await deps.directory.byIds(
      actor,
      rows.map((r) => r.contactId).filter((id): id is string => id !== null),
    )

    const conversations = sortInbox(rows).map((row) => enrich(row, contactos))
    return ok({ conversations, pending, channels })
  }
}

export type ConversationThread = {
  conversation: ConversationListItem
  messages: MessageRecord[]
  /** `true` si el contacto pidió no recibir más mensajes. */
  optedOut: boolean
  channel: Channel | null
}

export function getConversation(deps: Deps) {
  return async (actor: Actor, conversationId: string): Promise<Result<ConversationThread>> => {
    const allowed = requirePermission(actor, 'inbox:ver')
    if (!allowed.ok) return allowed

    const data = await withTenant({ tenantId: actor.tenantId, userId: actor.userId }, async (tx) => {
      const conversation = await deps.repository.findConversation(tx, conversationId)
      if (!conversation) return null

      return {
        conversation,
        messages: await deps.repository.listMessages(tx, conversationId, HISTORY_LIMIT),
        channels: await deps.repository.listChannels(tx),
      }
    })

    if (!data) return err(notFoundError('conversation_not_found', 'Esa conversación no existe'))

    const contactos = await deps.directory.byIds(actor, data.conversation.contactId ? [data.conversation.contactId] : [])
    const contacto = data.conversation.contactId ? contactos.get(data.conversation.contactId) : undefined

    return ok({
      conversation: enrich(data.conversation, contactos),
      messages: data.messages,
      optedOut: contacto?.optedOut ?? false,
      channel: data.channels.find((c) => c.id === data.conversation.channelId) ?? null,
    })
  }
}

type ContactMap = Awaited<ReturnType<Directory['byIds']>>

/**
 * Le pega el nombre del contacto a la conversación.
 *
 * Si todavía no hay contacto resuelto se usa el nombre que reporta WhatsApp, y
 * si tampoco hay, el identificador. Nunca queda una fila sin nombre: una lista
 * con renglones en blanco no se puede trabajar.
 */
function enrich(row: ConversationRecord, contacts: ContactMap): ConversationListItem {
  const contacto = row.contactId ? contacts.get(row.contactId) : undefined

  return {
    ...row,
    contactName: contacto?.name ?? row.pushName ?? row.externalId.split('@')[0] ?? 'Desconocido',
    contactHandle: contacto?.handle ?? null,
    contactPhone: contacto?.phone ?? null,
  }
}
