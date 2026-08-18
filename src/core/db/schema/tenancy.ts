import { boolean, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'

/**
 * Tenancy e identidad (P6, ADR-005).
 *
 * La jerarquía `tenant → team → member` está modelada desde el día uno aunque
 * hoy haya un solo creador con un solo equipo: agregar el segundo no puede
 * requerir una migración de datos.
 */

const now = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
const touched = () => timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    slug: text('slug').notNull(),
    name: text('name').notNull(),
    /** Zona de presentación por defecto de todo el tenant (ADR-008). */
    timeZone: text('time_zone').notNull().default('America/Argentina/Buenos_Aires'),
    /** Moneda en la que el tenant piensa sus objetivos. Los importes siguen llevando la suya. */
    defaultCurrency: text('default_currency').notNull().default('USD'),
    logoUrl: text('logo_url'),
    active: boolean('active').notNull().default(true),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [uniqueIndex('tenants_slug_key').on(t.slug)],
)

/**
 * Usuario de la plataforma. Vive fuera del tenant a propósito: la misma persona
 * puede pertenecer a dos tenants (el líder que asesora a otro creador) sin
 * duplicar su identidad ni su contraseña.
 */
export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    /** scrypt: `N$r$p$salt$hash`, todo en hex. Nulo con AUTH_DRIVER=supabase (ADR-003). */
    passwordHash: text('password_hash'),
    /** `sub` del proveedor externo de identidad, cuando lo hay. */
    externalId: text('external_id'),
    locale: text('locale').notNull().default('es-AR'),
    timeZone: text('time_zone').notNull().default('America/Argentina/Buenos_Aires'),
    active: boolean('active').notNull().default(true),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [uniqueIndex('users_email_key').on(t.email), index('users_external_id_idx').on(t.externalId)],
)

/**
 * Roles por tenant. Los permisos son un array de `recurso:accion`; los roles
 * `system` vienen con el seed y no se pueden borrar, pero sí duplicar y editar.
 */
export const roles = pgTable(
  'roles',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    name: text('name').notNull(),
    description: text('description'),
    permissions: text('permissions').array().notNull().default([]),
    system: boolean('system').notNull().default(false),
    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [uniqueIndex('roles_tenant_key_key').on(t.tenantId, t.key)],
)

/** Un usuario dentro de un tenant, con su rol. Es la fila que la sesión resuelve. */
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    roleId: uuid('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'restrict' }),
    active: boolean('active').notNull().default(true),
    createdAt: now(),
    updatedAt: touched(),
  },
  (t) => [
    uniqueIndex('memberships_tenant_user_key').on(t.tenantId, t.userId),
    index('memberships_user_idx').on(t.userId),
  ],
)
