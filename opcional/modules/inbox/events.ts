import { z } from 'zod'
import { defineEvent } from '@/core/events'

/**
 * Eventos del módulo `inbox`.
 *
 * Son el contrato público hacia el resto del sistema. `contacts` los escucha
 * para dejar el mensaje en el timeline de la persona sin que el inbox necesite
 * saber que el timeline existe.
 */

export const messageReceived = defineEvent(
  'inbox.message_received',
  'conversation',
  z.object({
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    contactId: z.string().uuid().nullable(),
    channel: z.string(),
    preview: z.string(),
    /** `true` la primera vez que esta persona escribe. */
    firstContact: z.boolean().default(false),
  }),
)

export const messageSent = defineEvent(
  'inbox.message_sent',
  'conversation',
  z.object({
    conversationId: z.string().uuid(),
    messageId: z.string().uuid(),
    contactId: z.string().uuid().nullable(),
    channel: z.string(),
    preview: z.string(),
  }),
)

export const conversationAssigned = defineEvent(
  'inbox.conversation_assigned',
  'conversation',
  z.object({
    conversationId: z.string().uuid(),
    assigneeId: z.string().uuid().nullable(),
  }),
)

export const conversationResolved = defineEvent(
  'inbox.conversation_resolved',
  'conversation',
  z.object({
    conversationId: z.string().uuid(),
    contactId: z.string().uuid().nullable(),
  }),
)
