import type { Money } from '@/core/money'
import type { Result } from '@/core/result'

/**
 * Puertos de integración (P4, sección 5.2 del prompt).
 *
 * Ninguno tiene implementación real todavía salvo `SocialInsightsPort` (Meta,
 * Iteración 5) y `StoragePort`. El resto existe como interfaz + mock funcional
 * porque cuesta media hora hoy y ahorra una refactorización grande después:
 * cuando llegue WhatsApp, el timeline del contacto y los casos de uso ya hablan
 * el idioma correcto.
 *
 * Regla: **ningún caso de uso importa un adapter concreto.** Habla con estas
 * interfaces y la implementación se resuelve en `src/integrations/registry`.
 */

export type { AccessToken, InsightsResponse, MetricName, MetricPoint, SocialAccount, SocialInsightsPort, SocialPlatform, SocialPost, SocialPostKind, UnavailableMetric } from './social-insights'

// ── MessagingPort — WhatsApp / DM. Futuro inmediato ─────────────────────────

export type OutboundMessage =
  | { kind: 'text'; to: string; body: string }
  | { kind: 'template'; to: string; template: string; language: string; variables: Record<string, string> }
  | { kind: 'media'; to: string; mediaType: 'image' | 'document' | 'audio' | 'video'; url: string; caption?: string }

export type MessageStatus = 'queued' | 'sent' | 'delivered' | 'read' | 'failed'

export type SentMessage = { messageId: string; status: MessageStatus; sentAt: Date }

/** Tipos de contenido que puede traer un mensaje, en el idioma del puerto. */
export type MessageMediaKind =
  | 'text'
  | 'image'
  | 'audio'
  | 'video'
  | 'document'
  | 'location'
  | 'contact'
  | 'sticker'
  | 'unknown'

/**
 * Un mensaje tal como lo entrega un proveedor, ya traducido al modelo del
 * puerto. **Ningún campo con la forma del proveedor llega hasta acá** (P5): eso
 * es exactamente lo que traduce el adapter.
 */
export type InboundMessage = {
  /** Instancia/cuenta del proveedor que lo recibió. Resuelve a qué canal pertenece. */
  channelKey: string
  /** Id del mensaje en el proveedor. Es la llave de idempotencia ante reentregas. */
  externalId: string
  /**
   * Id del hilo en el proveedor (el JID, en WhatsApp).
   *
   * **Es lo que hay que usar para responder**, no el teléfono: es el
   * identificador con el que el proveedor conoce a la conversación, y el único
   * que siempre existe.
   */
  conversationKey: string
  /**
   * Teléfono real en E.164, cuando el proveedor lo dice.
   *
   * `null` cuando la persona escribe con identificador enlazado y WhatsApp no
   * revela su número. En ese caso se puede conversar igual —el hilo alcanza—
   * pero no hay con qué buscarla en el CRM.
   */
  phone: string | null
  displayName: string | null
  /** `outbound` incluye lo que el dueño mandó desde su propio teléfono. */
  direction: 'inbound' | 'outbound'
  kind: MessageMediaKind
  body: string | null
  mediaUrl: string | null
  mediaMime: string | null
  mediaName: string | null
  occurredAt: Date
  /**
   * El sobre original, sólo cuando el proveedor mandó algo que no se pudo
   * interpretar del todo. Sirve para depurar sin tener que reproducir el caso.
   */
  raw: Record<string, unknown> | null
}

/**
 * Lo que puede llegar por el webhook de un proveedor de mensajería.
 *
 * `ignored` es parte del contrato y no un error: un proveedor manda decenas de
 * eventos que no nos interesan (presencia, "escribiendo…", grupos), y tratarlos
 * como falla llenaría los logs de ruido y haría creer que algo anda mal.
 */
export type InboundEvent =
  | { type: 'message'; message: InboundMessage }
  | { type: 'status'; channelKey: string; externalId: string; status: MessageStatus }
  | { type: 'connection'; channelKey: string; connected: boolean; phoneNumber: string | null }
  | { type: 'ignored'; reason: string }

export type MessagingPort = {
  readonly name: string
  send(message: OutboundMessage): Promise<Result<SentMessage>>
  /**
   * Ventana de 24 h de WhatsApp: fuera de ella sólo se pueden mandar plantillas
   * aprobadas. El puerto lo expone para que la UI pueda bloquear el input con un
   * cartel claro en vez de dejar que el envío falle.
   *
   * No todos los proveedores la tienen: la restricción es de la Cloud API
   * oficial de Meta. Un adapter sobre el protocolo de WhatsApp Web devuelve
   * siempre `true`, y hace bien.
   */
  canSendFreeform(conversationLastInboundAt: Date | null, now?: Date): boolean
  /**
   * Marca leído del lado del proveedor (el doble tilde azul).
   *
   * Pide el hilo además del mensaje porque ningún proveedor sabe ubicar un
   * mensaje sólo por su id: WhatsApp necesita el JID de la conversación.
   */
  markRead(input: { conversationKey: string; messageId: string }): Promise<Result<void>>
  /**
   * Identificador de hilo para una dirección.
   *
   * Existe para poder **empezar** una conversación: sin esto sólo se podría
   * responder a quien escribió primero, porque el id del hilo llegaría siempre
   * desde afuera. Cómo se arma es asunto del proveedor.
   */
  conversationKeyFor(address: string): string
  /**
   * Traduce el cuerpo crudo de un webhook a eventos del puerto (ACL, P5).
   *
   * Verifica la autenticidad primero: si el token no corresponde, devuelve error
   * y no interpreta nada. Es síncrono a propósito — no toca la red.
   */
  parseWebhook(input: { headers: Record<string, string>; rawBody: string }): Result<InboundEvent[]>
}

// ── PaymentPort — Hotmart, Mercado Pago, Stripe ─────────────────────────────

export type ExternalOrder = {
  externalId: string
  provider: string
  buyerEmail: string
  buyerName: string | null
  productExternalId: string | null
  amount: Money
  status: 'paid' | 'pending' | 'refunded' | 'disputed' | 'cancelled'
  paidAt: Date | null
}

export type PaymentPort = {
  readonly name: string
  getOrders(input: { from: Date; to: Date }): Promise<Result<ExternalOrder[]>>
  /** Verifica la firma y traduce el payload crudo del proveedor a nuestro modelo. */
  handleWebhook(input: { headers: Record<string, string>; rawBody: string }): Promise<Result<ExternalOrder[]>>
  refund(externalId: string, amount?: Money): Promise<Result<ExternalOrder>>
}

// ── EmailPort — transaccional y marketing ───────────────────────────────────

export type EmailMessage = {
  to: string
  subject: string
  html: string
  text?: string
  /** Marca los envíos comerciales: los que exigen consentimiento del contacto. */
  category: 'transactional' | 'marketing'
}

export type EmailPort = {
  readonly name: string
  send(message: EmailMessage): Promise<Result<{ messageId: string }>>
}

// ── CalendarPort — agendamiento de llamadas de cierre ───────────────────────

export type CalendarSlot = { start: Date; end: Date }

export type CalendarBooking = {
  externalId: string
  start: Date
  end: Date
  attendees: string[]
  joinUrl: string | null
  status: 'scheduled' | 'cancelled' | 'completed' | 'no_show'
}

export type CalendarPort = {
  readonly name: string
  availability(input: { ownerId: string; from: Date; to: Date }): Promise<Result<CalendarSlot[]>>
  book(input: { ownerId: string; slot: CalendarSlot; attendees: string[]; title: string }): Promise<Result<CalendarBooking>>
  cancel(externalId: string): Promise<Result<void>>
}

// ── AIPort — resúmenes, clasificación, sugerencias ──────────────────────────

export type AIPort = {
  readonly name: string
  /** Resumen de una conversación larga, para que el comercial se ponga al día. */
  summarize(input: { text: string; maxWords?: number }): Promise<Result<string>>
  /** Clasificación de intención contra un conjunto cerrado de etiquetas. */
  classify(input: { text: string; labels: string[] }): Promise<Result<{ label: string; confidence: number }>>
  /** Sugerencia de respuesta ante una objeción, con el contexto del producto. */
  suggestReply(input: { conversation: string; context: string }): Promise<Result<string>>
  /** Puntaje de calidad del lead, de 0 a 100. */
  scoreLead(input: { profile: string; signals: Record<string, unknown> }): Promise<Result<number>>
}

// ── StoragePort — archivos y material de apoyo ──────────────────────────────

export type StoredFile = { key: string; url: string; size: number; contentType: string }

export type StoragePort = {
  readonly name: string
  put(input: { key: string; body: Uint8Array; contentType: string }): Promise<Result<StoredFile>>
  /** URL firmada y expirable: el material de venta no es público. */
  signedUrl(key: string, expiresInSeconds?: number): Promise<Result<string>>
  remove(key: string): Promise<Result<void>>
}

// ── InvoicingPort — ARCA. Declarado, sin driver (ADR-008) ──────────────────

/**
 * El patrón completo de este adapter está descrito en `01-CORE-PLATAFORMA.md`
 * (sección 4). El kit no factura, así que el puerto queda declarado y sin
 * implementación: cuando haga falta, el contrato ya está y no hay que tocar
 * ningún caso de uso. Ver `docs/EXTENSIBILIDAD.md`.
 */
export type InvoicingPort = {
  readonly name: string
  authorize(input: { documentType: number; pointOfSale: number; total: Money; recipientTaxId: string }): Promise<Result<{ cae: string; expiresAt: Date; number: number; qr: string }>>
  lastAuthorized(pointOfSale: number, documentType: number): Promise<Result<number>>
  status(): Promise<Result<{ app: string; db: string; auth: string }>>
}

/** Nombres de los puertos, para el registro y la pantalla de integraciones. */
export const PORT_NAMES = [
  'socialInsights',
  'messaging',
  'payment',
  'email',
  'calendar',
  'ai',
  'storage',
  'invoicing',
] as const

export type PortName = (typeof PORT_NAMES)[number]
