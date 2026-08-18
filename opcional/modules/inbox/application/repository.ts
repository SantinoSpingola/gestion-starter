import type { DbClient } from '@/core/db/types'
import type { Actor } from '@/core/rbac'
import type { ConversationStatus, MessageDirection, MessageKind } from '../domain/conversation'

/** Puerto del repositorio del inbox. Lo implementa infraestructura. */

export type Channel = {
  id: string
  tenantId: string
  instanceName: string
  displayName: string
  phoneNumber: string | null
  active: boolean
  lastSeenAt: Date | null
}

export type ConversationRecord = {
  id: string
  channelId: string
  externalId: string
  contactId: string | null
  pushName: string | null
  status: ConversationStatus
  assigneeId: string | null
  assigneeName: string | null
  lastMessageAt: Date | null
  lastMessagePreview: string | null
  lastInboundAt: Date | null
  unreadCount: number
  createdAt: Date
}

/** Lo que ve la lista: el registro más el nombre que aporta `contacts` (ADR-010). */
export type ConversationListItem = ConversationRecord & {
  contactName: string
  contactHandle: string | null
  contactPhone: string | null
}

export type MessageRecord = {
  id: string
  conversationId: string
  externalId: string | null
  direction: MessageDirection
  kind: MessageKind
  body: string | null
  mediaUrl: string | null
  mediaMime: string | null
  mediaName: string | null
  authorId: string | null
  authorName: string | null
  status: 'pendiente' | 'enviado' | 'entregado' | 'leido' | 'fallido'
  failureReason: string | null
  sentAt: Date
}

/**
 * Datos que viven en `contacts` (ADR-010).
 *
 * El inbox necesita el nombre de la persona para dibujar la lista, pero **no
 * puede consultar la tabla `contacts`** (P2). Los pide por la superficie
 * pública, por lote.
 */
export type Directory = {
  byIds(actor: Actor, ids: readonly string[]): Promise<Map<string, { name: string; handle: string | null; phone: string | null; optedOut: boolean }>>
  /** Encuentra o crea el contacto de un teléfono que escribió por primera vez. */
  resolveByPhone(actor: Actor, input: { phone: string; name: string | null }): Promise<string | null>
}

export type InboxFilters = {
  status?: ConversationStatus
  /** `null` explícito trae sólo las que no tomó nadie. */
  assigneeId?: string | null
  search?: string
  limit?: number
}

export type InboxRepository = {
  // ── Canales ───────────────────────────────────────────────────────────────
  listChannels(tx: DbClient): Promise<Channel[]>
  /** Sin tenant: la usa el webhook, que llega sin sesión. Ver `receive.ts`. */
  findChannelByInstance(tx: DbClient, instanceName: string): Promise<Channel | null>
  insertChannel(
    tx: DbClient,
    tenantId: string,
    data: { instanceName: string; displayName: string; phoneNumber: string | null },
  ): Promise<Channel>
  updateChannel(
    tx: DbClient,
    channelId: string,
    data: Partial<Pick<Channel, 'displayName' | 'phoneNumber' | 'active' | 'lastSeenAt'>>,
  ): Promise<Channel | null>

  // ── Conversaciones ────────────────────────────────────────────────────────
  listConversations(tx: DbClient, filters: InboxFilters): Promise<ConversationRecord[]>
  findConversation(tx: DbClient, conversationId: string): Promise<ConversationRecord | null>
  findConversationByExternalId(tx: DbClient, channelId: string, externalId: string): Promise<ConversationRecord | null>

  insertConversation(
    tx: DbClient,
    tenantId: string,
    data: { channelId: string; externalId: string; contactId: string | null; pushName: string | null },
  ): Promise<ConversationRecord>

  updateConversation(
    tx: DbClient,
    conversationId: string,
    data: Partial<
      Pick<
        ConversationRecord,
        'status' | 'assigneeId' | 'contactId' | 'pushName' | 'lastMessageAt' | 'lastMessagePreview' | 'lastInboundAt' | 'unreadCount'
      >
    >,
  ): Promise<ConversationRecord | null>

  /** Cuántas esperan respuesta. Alimenta el contador del menú. */
  countPending(tx: DbClient): Promise<number>

  // ── Mensajes ──────────────────────────────────────────────────────────────
  listMessages(tx: DbClient, conversationId: string, limit: number): Promise<MessageRecord[]>

  /**
   * Inserta un mensaje, o no hace nada si su `externalId` ya existe.
   *
   * La idempotencia vive acá y no en el caso de uso porque el único punto donde
   * se puede resolver sin condición de carrera es el `on conflict do nothing`
   * del motor: dos entregas del mismo webhook llegan en paralelo.
   */
  insertMessage(
    tx: DbClient,
    tenantId: string,
    data: {
      conversationId: string
      externalId: string | null
      direction: MessageDirection
      kind: MessageKind
      body: string | null
      mediaUrl: string | null
      mediaMime: string | null
      mediaName: string | null
      /** Sobre original, sólo cuando algo no se pudo interpretar. Para depurar. */
      raw: Record<string, unknown> | null
      authorId: string | null
      status: MessageRecord['status']
      sentAt: Date
    },
  ): Promise<{ message: MessageRecord; created: boolean }>

  updateMessageStatus(
    tx: DbClient,
    externalId: string,
    status: MessageRecord['status'],
    failureReason?: string | null,
  ): Promise<void>
}
