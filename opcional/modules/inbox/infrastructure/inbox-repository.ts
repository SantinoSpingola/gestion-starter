import { and, desc, eq, isNull, or, sql } from 'drizzle-orm'
import { users } from '@/core/db/schema'
import type { Channel, ConversationRecord, InboxRepository, MessageRecord } from '../application/repository'
import { conversations, inboxChannels, messages } from './schema'

/**
 * Repositorio del inbox.
 *
 * La lista de conversaciones no hace un join por fila: el último mensaje, su
 * preview y el contador de no leídos están desnormalizados en `conversations` y
 * los mantiene el caso de uso al escribir. Con una bandeja que se refresca cada
 * pocos segundos, resolver eso por consulta sería el gasto principal del
 * sistema.
 */

const CONVERSATION_COLUMNS = {
  id: conversations.id,
  channelId: conversations.channelId,
  externalId: conversations.externalId,
  contactId: conversations.contactId,
  pushName: conversations.pushName,
  status: conversations.status,
  assigneeId: conversations.assigneeId,
  assigneeName: users.name,
  lastMessageAt: conversations.lastMessageAt,
  lastMessagePreview: conversations.lastMessagePreview,
  lastInboundAt: conversations.lastInboundAt,
  unreadCount: conversations.unreadCount,
  createdAt: conversations.createdAt,
}

const CHANNEL_COLUMNS = {
  id: inboxChannels.id,
  tenantId: inboxChannels.tenantId,
  instanceName: inboxChannels.instanceName,
  displayName: inboxChannels.displayName,
  phoneNumber: inboxChannels.phoneNumber,
  active: inboxChannels.active,
  lastSeenAt: inboxChannels.lastSeenAt,
}

const DEFAULT_LIMIT = 100

export function createInboxRepository(): InboxRepository {
  return {
    // ── Canales ─────────────────────────────────────────────────────────────
    async listChannels(tx) {
      return tx.select(CHANNEL_COLUMNS).from(inboxChannels).orderBy(inboxChannels.createdAt)
    },

    async findChannelByInstance(tx, instanceName) {
      const filas = await tx
        .select(CHANNEL_COLUMNS)
        .from(inboxChannels)
        .where(eq(inboxChannels.instanceName, instanceName))
        .limit(1)

      return filas[0] ?? null
    },

    async insertChannel(tx, tenantId, data) {
      const filas = await tx
        .insert(inboxChannels)
        .values({ tenantId, ...data })
        .returning(CHANNEL_COLUMNS)

      return first(filas, 'No se pudo crear el canal')
    },

    async updateChannel(tx, channelId, data) {
      const filas = await tx
        .update(inboxChannels)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(inboxChannels.id, channelId))
        .returning(CHANNEL_COLUMNS)

      return filas[0] ?? null
    },

    // ── Conversaciones ──────────────────────────────────────────────────────
    async listConversations(tx, filters) {
      const busqueda = filters.search?.trim()

      return tx
        .select(CONVERSATION_COLUMNS)
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.assigneeId))
        .where(
          and(
            filters.status ? eq(conversations.status, filters.status) : undefined,
            filters.assigneeId === null
              ? isNull(conversations.assigneeId)
              : filters.assigneeId
                ? eq(conversations.assigneeId, filters.assigneeId)
                : undefined,
            busqueda
              ? or(
                  sql`${conversations.lastMessagePreview} ilike ${`%${busqueda}%`}`,
                  sql`${conversations.pushName} ilike ${`%${busqueda}%`}`,
                  sql`${conversations.externalId} ilike ${`%${busqueda}%`}`,
                )
              : undefined,
          ),
        )
        // El orden fino lo pone el dominio; acá sólo se acota lo que se trae.
        .orderBy(desc(conversations.lastMessageAt))
        .limit(filters.limit ?? DEFAULT_LIMIT)
    },

    async findConversation(tx, conversationId) {
      const filas = await tx
        .select(CONVERSATION_COLUMNS)
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.assigneeId))
        .where(eq(conversations.id, conversationId))
        .limit(1)

      return filas[0] ?? null
    },

    async findConversationByExternalId(tx, channelId, externalId) {
      const filas = await tx
        .select(CONVERSATION_COLUMNS)
        .from(conversations)
        .leftJoin(users, eq(users.id, conversations.assigneeId))
        .where(and(eq(conversations.channelId, channelId), eq(conversations.externalId, externalId)))
        .limit(1)

      return filas[0] ?? null
    },

    async insertConversation(tx, tenantId, data) {
      const filas = await tx
        .insert(conversations)
        .values({ tenantId, ...data })
        // Dos mensajes de la misma persona pueden llegar a la vez.
        .onConflictDoUpdate({
          target: [conversations.tenantId, conversations.channelId, conversations.externalId],
          set: { updatedAt: new Date() },
        })
        .returning({ ...CONVERSATION_COLUMNS, assigneeName: sql<string | null>`null` })

      return first(filas, 'No se pudo crear la conversación')
    },

    async updateConversation(tx, conversationId, data) {
      const filas = await tx
        .update(conversations)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(conversations.id, conversationId))
        .returning({ ...CONVERSATION_COLUMNS, assigneeName: sql<string | null>`null` })

      return filas[0] ?? null
    },

    async countPending(tx) {
      const filas = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(conversations)
        .where(eq(conversations.status, 'pendiente'))

      return filas[0]?.total ?? 0
    },

    // ── Mensajes ────────────────────────────────────────────────────────────
    async listMessages(tx, conversationId, limit) {
      const filas = await tx
        .select({
          id: messages.id,
          conversationId: messages.conversationId,
          externalId: messages.externalId,
          direction: messages.direction,
          kind: messages.kind,
          body: messages.body,
          mediaUrl: messages.mediaUrl,
          mediaMime: messages.mediaMime,
          mediaName: messages.mediaName,
          authorId: messages.authorId,
          authorName: users.name,
          status: messages.status,
          failureReason: messages.failureReason,
          sentAt: messages.sentAt,
        })
        .from(messages)
        .leftJoin(users, eq(users.id, messages.authorId))
        .where(eq(messages.conversationId, conversationId))
        // Se traen los últimos y después se dan vuelta: en un hilo largo lo que
        // importa es el final, no el principio.
        .orderBy(desc(messages.sentAt))
        .limit(limit)

      return filas.reverse()
    },

    async insertMessage(tx, tenantId, data) {
      const filas = await tx
        .insert(messages)
        .values({ tenantId, ...data })
        .onConflictDoNothing({ target: [messages.tenantId, messages.externalId] })
        .returning()

      const insertado = filas[0]
      if (insertado) return { message: toMessage(insertado), created: true }

      // Ya existía: el webhook se reentregó. Se devuelve el que está.
      const existente = data.externalId
        ? await tx.select().from(messages).where(eq(messages.externalId, data.externalId)).limit(1)
        : []

      const previo = existente[0]
      if (!previo) throw new Error('No se pudo insertar el mensaje ni encontrar el existente')

      return { message: toMessage(previo), created: false }
    },

    async updateMessageStatus(tx, externalId, status, failureReason) {
      await tx
        .update(messages)
        .set({ status, failureReason: failureReason ?? null })
        .where(eq(messages.externalId, externalId))
    },
  }
}

type MessageRow = typeof messages.$inferSelect

function toMessage(row: MessageRow): MessageRecord {
  return {
    id: row.id,
    conversationId: row.conversationId,
    externalId: row.externalId,
    direction: row.direction,
    kind: row.kind,
    body: row.body,
    mediaUrl: row.mediaUrl,
    mediaMime: row.mediaMime,
    mediaName: row.mediaName,
    authorId: row.authorId,
    authorName: null,
    status: row.status,
    failureReason: row.failureReason,
    sentAt: row.sentAt,
  }
}

function first<T>(rows: T[], message: string): T {
  const row = rows[0]
  if (!row) throw new Error(message)
  return row
}

export type { Channel, ConversationRecord }
