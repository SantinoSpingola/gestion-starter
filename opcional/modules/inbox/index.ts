import type { ModuleNavigation } from '@/core/navigation'
import { port } from '@/integrations/registry'
import { contactsModule, normalizePhone } from '@/modules/contacts'
import { getConversation, listInbox } from './application/read-inbox'
import { receiveEvents } from './application/receive'
import { assignConversation, markRead, sendMessage, setConversationStatus } from './application/reply'
import type { Directory } from './application/repository'
import { createInboxRepository } from './infrastructure/inbox-repository'

/**
 * Superficie pública del módulo `inbox` — el contact center.
 *
 * Única puerta (P2) y raíz de composición: acá se eligen el repositorio, el
 * adapter de mensajería y la implementación del directorio, y se inyectan en los
 * casos de uso. Ni `app/` ni ningún otro módulo ven infraestructura.
 */

const repository = createInboxRepository()

/**
 * Directorio de contactos (ADR-010).
 *
 * **El único lugar del módulo que nombra a `contacts`**, y lo hace por su
 * superficie pública. El resto del inbox habla con esta interfaz y no sabe de
 * dónde salen los nombres.
 */
const directory: Directory = {
  async byIds(actor, ids) {
    if (ids.length === 0) return new Map()

    const result = await contactsModule.listByIds(actor, ids)
    if (!result.ok) return new Map()

    return new Map(
      result.value.map((c) => [c.id, { name: c.name, handle: c.handle, phone: c.phone, optedOut: c.optedOut }]),
    )
  },

  /**
   * El contacto de quien escribió.
   *
   * `reuseExisting` es lo que hace que la persona que ya estaba en el CRM no se
   * duplique al mandar su primer WhatsApp: se reencuentra por teléfono y la
   * conversación queda enganchada a su ficha, con su historial de compras y su
   * pipeline.
   */
  async resolveByPhone(actor, input) {
    const normalizado = normalizePhone(input.phone)
    if (!normalizado.ok) return null
    const phone = normalizado.value

    const result = await contactsModule.create(actor, {
      name: input.name?.trim() || phone,
      phone,
      origin: 'whatsapp',
      reuseExisting: true,
    })

    return result.ok ? result.value.contact.id : null
  },
}

const deps = { repository, directory, messaging: port('messaging') }

export const inboxModule = {
  list: listInbox(deps),
  get: getConversation(deps),
  send: sendMessage(deps),
  assign: assignConversation(deps),
  setStatus: setConversationStatus(deps),
  markRead: markRead(deps),

  /** Entrada del webhook. No lleva actor: la dispara el proveedor, no una persona. */
  receive: receiveEvents(deps),
}

export const inboxNavigation: ModuleNavigation = {
  groups: [
    {
      id: 'trabajo',
      label: null,
      order: 7,
      items: [
        { id: 'inbox', label: 'Conversaciones', href: '/conversaciones', icon: 'chat', permission: 'inbox:ver' },
      ],
    },
  ],
  commands: [
    {
      id: 'inbox.ir',
      label: 'Conversaciones',
      keywords: ['whatsapp', 'chat', 'mensajes', 'bandeja', 'contact center'],
      icon: 'chat',
      href: '/conversaciones',
      permission: 'inbox:ver',
      group: 'Ir a',
    },
  ],
}

// ── Contrato público ────────────────────────────────────────────────────────

export { conversationAssigned, conversationResolved, messageReceived, messageSent } from './events'

export {
  CONVERSATION_STATUSES,
  STATUS_LABELS,
  WAITING_ALERT_MINUTES,
  previewOf,
  waitingMinutes,
  type ConversationStatus,
  type MessageDirection,
  type MessageKind,
} from './domain/conversation'

export type {
  Channel,
  ConversationListItem,
  InboxFilters,
  MessageRecord,
} from './application/repository'

export type { ConversationThread, Inbox } from './application/read-inbox'
