import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { tenants, users } from './tenancy'

/** Infraestructura transversal: eventos, auditoría, jobs, notificaciones, campos propios. */

const now = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

// ── Event bus (P3, ADR-004) ──────────────────────────────────────────────────

export const eventStatus = pgEnum('event_status', ['pending', 'processing', 'done', 'failed'])

/**
 * Outbox. `publish()` escribe acá DENTRO de la transacción de negocio: no puede
 * existir un evento sin su cambio ni un cambio sin su evento.
 */
export const domainEvents = pgTable(
  'domain_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** `lead.created`, `deal.won`, `stage.changed`. */
    type: text('type').notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
    /** Versión del contrato del payload; permite evolucionarlo sin romper handlers viejos. */
    version: integer('version').notNull().default(1),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
    status: eventStatus('status').notNull().default('pending'),
    createdAt: now(),
  },
  (t) => [
    // El despachador barre por (status, occurredAt): este índice es su plan.
    index('domain_events_dispatch_idx').on(t.status, t.occurredAt),
    index('domain_events_tenant_type_idx').on(t.tenantId, t.type, t.occurredAt),
    index('domain_events_aggregate_idx').on(t.aggregateType, t.aggregateId),
  ],
)

/**
 * Idempotencia: la clave única `(event_id, handler_name)` ES la garantía.
 * Un handler que ya corrió no vuelve a correr aunque el evento se reentregue.
 */
export const eventHandled = pgTable(
  'event_handled',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // Denormalizado desde `domain_events` a propósito: permite que la política
    // de RLS sea un filtro directo en vez de un subselect, y que la cola de
    // fallidos se consulte por tenant sin join.
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => domainEvents.id, { onDelete: 'cascade' }),
    handlerName: text('handler_name').notNull(),
    status: eventStatus('status').notNull().default('done'),
    attempts: integer('attempts').notNull().default(1),
    lastError: text('last_error'),
    /** Cuándo vuelve a intentarse. Nulo = no hay más reintentos pendientes. */
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('event_handled_event_handler_key').on(t.eventId, t.handlerName),
    index('event_handled_retry_idx').on(t.status, t.nextRetryAt),
  ],
)

// ── Auditoría (sección 3 del core) ───────────────────────────────────────────

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id'),
    action: text('action').notNull(),
    /** `{ before, after }` sólo con los campos que cambiaron. */
    diff: jsonb('diff').$type<{ before?: Record<string, unknown>; after?: Record<string, unknown> }>(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: now(),
  },
  (t) => [
    index('audit_log_entity_idx').on(t.tenantId, t.entity, t.entityId, t.createdAt),
    index('audit_log_actor_idx').on(t.tenantId, t.actorId, t.createdAt),
  ],
)

// ── Jobs ─────────────────────────────────────────────────────────────────────

export const jobStatus = pgEnum('job_status', ['pending', 'running', 'done', 'failed'])

export const jobQueue = pgTable(
  'job_queue',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    status: jobStatus('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    runAt: timestamp('run_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('job_queue_dispatch_idx').on(t.status, t.runAt)],
)

// ── Notificaciones ───────────────────────────────────────────────────────────

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    /** Ruta interna a la que lleva el click. Siempre relativa. */
    href: text('href'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: now(),
  },
  (t) => [index('notifications_inbox_idx').on(t.tenantId, t.userId, t.readAt, t.createdAt)],
)

// ── Extension point 1: campos personalizados ─────────────────────────────────

export const customFieldType = pgEnum('custom_field_type', [
  'text',
  'number',
  'money',
  'date',
  'boolean',
  'select',
  'multiselect',
  'url',
])

/**
 * Definidos por tenant sobre cualquier entidad. El renderizado en formularios y
 * tablas se deriva de acá, así que agregar un campo no toca una línea de código.
 */
export const customFieldDefinitions = pgTable(
  'custom_field_definitions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** `contact`, `opportunity`, `product`… */
    entity: text('entity').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    type: customFieldType('type').notNull(),
    helpText: text('help_text'),
    required: boolean('required').notNull().default(false),
    /** Opciones de `select`/`multiselect`: `[{ value, label }]`. */
    options: jsonb('options').$type<{ value: string; label: string }[]>().notNull().default([]),
    position: integer('position').notNull().default(0),
    showInTable: boolean('show_in_table').notNull().default(false),
    active: boolean('active').notNull().default(true),
    createdAt: now(),
  },
  (t) => [
    uniqueIndex('custom_field_definitions_key').on(t.tenantId, t.entity, t.key),
    index('custom_field_definitions_entity_idx').on(t.tenantId, t.entity, t.position),
  ],
)

/**
 * Valores en tabla aparte y no en un `jsonb` de la entidad: así se pueden
 * filtrar e indexar sin tocar el schema de cada módulo, y el módulo dueño de la
 * entidad no necesita saber que los campos personalizados existen.
 */
export const customFieldValues = pgTable(
  'custom_field_values',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    definitionId: uuid('definition_id')
      .notNull()
      .references(() => customFieldDefinitions.id, { onDelete: 'cascade' }),
    entity: text('entity').notNull(),
    entityId: uuid('entity_id').notNull(),
    value: jsonb('value').$type<unknown>(),
    createdAt: now(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('custom_field_values_key').on(t.definitionId, t.entityId),
    index('custom_field_values_entity_idx').on(t.tenantId, t.entity, t.entityId),
  ],
)

// ── Extension point 4: webhooks salientes ────────────────────────────────────

export const webhookSubscriptions = pgTable(
  'webhook_subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    /** Tipos de evento suscriptos. `['*']` = todos. */
    eventTypes: text('event_types').array().notNull().default([]),
    /** Secreto de la firma HMAC-SHA256 del cuerpo. Cifrado en reposo. */
    secret: text('secret').notNull(),
    active: boolean('active').notNull().default(true),
    createdAt: now(),
  },
  (t) => [index('webhook_subscriptions_tenant_idx').on(t.tenantId, t.active)],
)

export const webhookDeliveries = pgTable(
  'webhook_deliveries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    subscriptionId: uuid('subscription_id')
      .notNull()
      .references(() => webhookSubscriptions.id, { onDelete: 'cascade' }),
    eventId: uuid('event_id')
      .notNull()
      .references(() => domainEvents.id, { onDelete: 'cascade' }),
    status: jobStatus('status').notNull().default('pending'),
    attempts: integer('attempts').notNull().default(0),
    responseStatus: integer('response_status'),
    lastError: text('last_error'),
    createdAt: now(),
  },
  (t) => [index('webhook_deliveries_subscription_idx').on(t.subscriptionId, t.createdAt)],
)

// ── Listas configurables (P7, ADR-007) ───────────────────────────────────────

/**
 * Toda lista que el negocio puede querer cambiar sin llamar a un programador:
 * orígenes de lead, motivos de pérdida, etiquetas, tipos de producto.
 * `system` marca las que el código referencia por `key` y no se pueden borrar.
 */
export const configLists = pgTable(
  'config_lists',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    /** `lead_source`, `loss_reason`, `contact_tag`, `product_type`… */
    list: text('list').notNull(),
    key: text('key').notNull(),
    label: text('label').notNull(),
    /** Token de color del sistema de diseño (`accent`, `success`…), no un hex. */
    color: text('color'),
    position: integer('position').notNull().default(0),
    system: boolean('system').notNull().default(false),
    active: boolean('active').notNull().default(true),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: now(),
  },
  (t) => [
    uniqueIndex('config_lists_key').on(t.tenantId, t.list, t.key),
    index('config_lists_list_idx').on(t.tenantId, t.list, t.position),
  ],
)
