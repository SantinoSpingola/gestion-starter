import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { tenants, users } from '@/core/db/schema'

/**
 * Tablas del módulo `inbox`. Privadas del módulo (P2): nadie las lee desde
 * afuera, ni siquiera para mostrar un contador.
 */

const now = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const touched = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()

/**
 * Canal de la conversación.
 *
 * Hoy sólo WhatsApp, pero el enum existe desde el principio: agregar Instagram
 * después es sumar un valor, y no partir en dos todas las consultas de la
 * bandeja porque las conversaciones de cada canal viven en tablas distintas.
 */
export const conversationChannel = pgEnum('conversation_channel', ['whatsapp', 'instagram'])

/**
 * Estado de la conversación.
 *
 * `pendiente` es la que espera algo de nosotros; `abierta`, la que está en
 * curso; `resuelta`, la cerrada. Tres y no cinco: cada estado que nadie usa es
 * un filtro más en la bandeja y una decisión más para quien atiende.
 */
export const conversationStatus = pgEnum('conversation_status', ['pendiente', 'abierta', 'resuelta'])

export const messageDirection = pgEnum('message_direction', ['entrante', 'saliente'])

/** Tipos de mensaje. `desconocido` es deliberado: ver el ACL. */
export const messageKind = pgEnum('message_kind', [
  'texto',
  'imagen',
  'audio',
  'video',
  'documento',
  'ubicacion',
  'contacto',
  'sticker',
  'desconocido',
])

export const messageStatus = pgEnum('message_status', ['pendiente', 'enviado', 'entregado', 'leido', 'fallido'])

/**
 * Un número conectado.
 *
 * **`instanceName` es único a nivel global, no por tenant**, y es a propósito:
 * el webhook de Evolution llega sin sesión y sin saber de quién es, y lo único
 * que trae para identificarse es el nombre de la instancia. Si dos espacios
 * pudieran llamar igual a su instancia, un mensaje entrante podría caer en la
 * bandeja del cliente equivocado. La unicidad global lo hace imposible.
 */
export const inboxChannels = pgTable(
  'inbox_channels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),

    channel: conversationChannel('channel').notNull().default('whatsapp'),
    /** Nombre de la instancia en Evolution. Es la llave con la que entra el webhook. */
    instanceName: text('instance_name').notNull(),
    /** Cómo se llama el número para el equipo: "Ventas", "Soporte". */
    displayName: text('display_name').notNull(),
    /** El número conectado, en E.164. Informativo: lo reporta el proveedor. */
    phoneNumber: text('phone_number'),

    active: boolean('active').notNull().default(true),
    /** Última vez que el proveedor mandó algo. Sirve para saber si el número sigue vivo. */
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }),

    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [
    uniqueIndex('inbox_channels_instance_key').on(t.instanceName),
    index('inbox_channels_tenant_idx').on(t.tenantId),
  ],
)

/**
 * Una conversación con una persona por un canal.
 *
 * `externalId` es el identificador del proveedor (el JID de WhatsApp). La clave
 * única sobre (canal, externalId) es lo que hace que dos mensajes seguidos de la
 * misma persona caigan en el mismo hilo en vez de abrir dos.
 */
export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id')
      .notNull()
      .references(() => inboxChannels.id, { onDelete: 'cascade' }),

    /** JID de WhatsApp (`5491122334455@s.whatsapp.net`) o el id del proveedor que sea. */
    externalId: text('external_id').notNull(),
    /**
     * A quién pertenece. Sin FK declarada contra `contacts`: el contacto vive en
     * otro módulo y una FK sería un acoplamiento de schema que P2 no permite.
     * La integridad la sostiene el caso de uso, que resuelve el contacto por la
     * superficie pública de `contacts` antes de escribir acá.
     */
    contactId: uuid('contact_id'),
    /** Nombre que reporta WhatsApp. Se usa si el contacto todavía no tiene uno. */
    pushName: text('push_name'),

    status: conversationStatus('status').notNull().default('pendiente'),
    /** Nulo = de nadie. La bandeja es compartida: cualquiera puede tomarla. */
    assigneeId: uuid('assignee_id').references(() => users.id, { onDelete: 'set null' }),

    // ── Desnormalizado para que la lista no necesite un join por fila ────────
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    lastMessagePreview: text('last_message_preview'),
    lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
    unreadCount: integer('unread_count').notNull().default(0),

    closedAt: timestamp('closed_at', { withTimezone: true }),
    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [
    uniqueIndex('conversations_external_key').on(t.tenantId, t.channelId, t.externalId),
    // El orden natural de la bandeja: por estado y por lo más reciente arriba.
    index('conversations_inbox_idx').on(t.tenantId, t.status, t.lastMessageAt),
    index('conversations_assignee_idx').on(t.tenantId, t.assigneeId),
    index('conversations_contact_idx').on(t.tenantId, t.contactId),
  ],
)

/**
 * Un mensaje.
 *
 * `externalId` guarda el id del proveedor y tiene índice único: un webhook que
 * se reentrega —cosa que Evolution hace— no puede duplicar el mensaje en el
 * hilo. Es nulo mientras el mensaje saliente todavía no se confirmó, y el índice
 * único de Postgres admite varios nulos, así que no molesta.
 */
export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),

    externalId: text('external_id'),
    direction: messageDirection('direction').notNull(),
    kind: messageKind('kind').notNull().default('texto'),

    body: text('body'),
    mediaUrl: text('media_url'),
    mediaMime: text('media_mime'),
    mediaName: text('media_name'),

    /** Quién del equipo lo mandó. Nulo en los entrantes. */
    authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
    status: messageStatus('status').notNull().default('enviado'),
    failureReason: text('failure_reason'),

    /** Lo que el proveedor no supo traducir, por si hay que depurar. */
    raw: jsonb('raw').$type<Record<string, unknown>>(),

    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
    createdAt: now(),
  },
  (t) => [
    index('messages_conversation_idx').on(t.tenantId, t.conversationId, t.sentAt),
    uniqueIndex('messages_external_key').on(t.tenantId, t.externalId),
  ],
)
