import { money } from '@/core/money'
import { ok, unavailableError, err } from '@/core/result'
import type {
  AIPort,
  CalendarPort,
  EmailPort,
  InvoicingPort,
  MessagingPort,
  MetricName,
  MetricPoint,
  PaymentPort,
  SocialInsightsPort,
  StoragePort,
} from '@/integrations/_ports'
import { createRng } from './random'

/**
 * Adapters mock (P4).
 *
 * No son stubs vacíos: producen datos plausibles y determinísticos, y simulan
 * los modos de falla que importan (una métrica que el proveedor deja de
 * devolver, la ventana de 24 h de WhatsApp, un reembolso). Sin eso, la primera
 * vez que se enchufa el proveedor real aparecen todos los casos borde juntos.
 */

const ACCOUNT_METRICS: MetricName[] = [
  'reach',
  'impressions',
  'views',
  'interactions',
  'profile_visits',
  'followers',
  'link_clicks',
]
const POST_METRICS: MetricName[] = ['reach', 'views', 'interactions', 'likes', 'saves', 'shares', 'comments']

const dayKeysBetween = (from: Date, to: Date): string[] => {
  const keys: string[] = []
  for (let t = from.getTime(); t < to.getTime(); t += 86_400_000) {
    const iso = new Date(t).toISOString().slice(0, 10)
    keys.push(iso)
  }
  return keys
}

export const mockSocialInsights: SocialInsightsPort = {
  name: 'mock',

  listAccounts: async () =>
    ok([
      {
        externalId: 'ig_17841400000000001',
        platform: 'instagram',
        username: 'academia.demo',
        name: 'Academia (demo)',
        accountType: 'BUSINESS',
        followers: 48_320,
        avatarUrl: null,
      },
    ]),

  accountMetrics: async (_token, { accountId, from, to }) => {
    const rng = createRng(`account:${accountId}`)
    const days = dayKeysBetween(from, to)
    const data: MetricPoint[] = []
    let followers = 42_000

    for (const date of days) {
      // Tendencia creciente con ruido: los seguidores no bajan de golpe.
      followers += rng.int(-20, 140)
      const base = rng.int(4_000, 26_000)

      for (const metric of ACCOUNT_METRICS) {
        const value =
          metric === 'followers'
            ? followers
            : metric === 'reach'
              ? base
              : metric === 'impressions'
                ? Math.round(base * rng.float(1.2, 1.9))
                : // Las visualizaciones superan al alcance: la misma persona
                  // vuelve a ver el video.
                  metric === 'views'
                  ? Math.round(base * rng.float(1.1, 2.4))
                  : metric === 'interactions'
                    ? Math.round(base * rng.float(0.03, 0.11))
                    : metric === 'profile_visits'
                      ? Math.round(base * rng.float(0.02, 0.06))
                      : Math.round(base * rng.float(0.004, 0.015))

        data.push({ metric, value, date, definitionVersion: 1 })
      }
    }

    return ok({
      data,
      // Meta quitó el conteo de vistas de las consultas de posts en 2026: el
      // mock lo refleja para que la UI ejercite el camino de degradación.
      unavailable: [{ metric: 'impressions', reason: 'La métrica dejó de estar disponible para este tipo de cuenta' }],
    })
  },

  listPosts: async (_token, { accountId, from, to, limit = 30 }) => {
    const rng = createRng(`posts:${accountId}`)
    const span = to.getTime() - from.getTime()
    const kinds = ['reel', 'post', 'carousel', 'video'] as const

    return ok(
      Array.from({ length: limit }, (_, i) => ({
        externalId: `ig_post_${i + 1}`,
        platform: 'instagram' as const,
        kind: rng.pick(kinds),
        permalink: `https://www.instagram.com/p/demo${i + 1}/`,
        thumbnailUrl: null,
        caption: rng.pick([
          'Los 3 errores que te están costando ventas por chat',
          'Cómo cerrar una mentoría de 4 cifras sin llamada',
          'Esto nadie te lo cuenta sobre vender por Instagram',
          'Respondé esto la próxima vez que te digan "es caro"',
        ]),
        publishedAt: new Date(from.getTime() + rng.float(0, span)),
      })),
    )
  },

  postMetrics: async (_token, { postIds }) => {
    const data: Record<string, MetricPoint[]> = {}

    for (const postId of postIds) {
      const rng = createRng(`post:${postId}`)
      const date = new Date().toISOString().slice(0, 10)
      const reach = rng.int(800, 90_000)

      data[postId] = POST_METRICS.map((metric) => ({
        metric,
        value:
          metric === 'reach'
            ? reach
            : metric === 'views'
              ? Math.round(reach * rng.float(1.05, 2.2))
              : metric === 'interactions'
                ? Math.round(reach * rng.float(0.02, 0.09))
                : // Los "me gusta" son el grueso de las interacciones; el resto
                  // —guardados, compartidos, comentarios— son un orden menor.
                  metric === 'likes'
                  ? Math.round(reach * rng.float(0.015, 0.07))
                  : Math.round(reach * rng.float(0.001, 0.02)),
        date,
        definitionVersion: 1,
      }))
    }

    return ok({ data, unavailable: [] })
  },

  refreshToken: async (token) =>
    ok({ ...token, expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60_000) }),
}

export const mockMessaging: MessagingPort = {
  name: 'mock',

  send: async (message) => {
    const rng = createRng(`msg:${message.to}:${Date.now()}`)
    return ok({
      messageId: `wamid.mock.${rng.int(1e8, 9e8)}`,
      status: 'sent' as const,
      sentAt: new Date(),
    })
  },

  /** La ventana de 24 h de WhatsApp, que la UI necesita para bloquear el input. */
  canSendFreeform: (lastInboundAt, now = new Date()) =>
    lastInboundAt !== null && now.getTime() - lastInboundAt.getTime() < 24 * 60 * 60_000,

  markRead: async () => ok(undefined),

  /**
   * El mock no acepta webhooks: si lo hiciera, un entorno mal configurado
   * tragaría mensajes reales y los daría por buenos sin verificar nada.
   */
  parseWebhook: () =>
    err(unavailableError('messaging_mock', 'El proveedor de mensajería es un mock: no recibe webhooks.')),

  conversationKeyFor: (address) => `mock:${address.replace(/\D/g, '')}`,
}

export const mockPayment: PaymentPort = {
  name: 'mock',
  getOrders: async () => ok([]),
  handleWebhook: async () =>
    err(unavailableError('payment_mock', 'El adapter mock no procesa webhooks de pago')),
  refund: async (externalId) =>
    ok({
      externalId,
      provider: 'mock',
      buyerEmail: 'demo@example.com',
      buyerName: null,
      productExternalId: null,
      amount: money(0, 'USD'),
      status: 'refunded' as const,
      paidAt: null,
    }),
}

export const mockEmail: EmailPort = {
  name: 'mock',
  send: async () => ok({ messageId: `mock-${crypto.randomUUID()}` }),
}

export const mockCalendar: CalendarPort = {
  name: 'mock',

  availability: async ({ ownerId, from, to }) => {
    const rng = createRng(`cal:${ownerId}`)
    const slots = []
    for (let t = from.getTime(); t < to.getTime(); t += 86_400_000) {
      const day = new Date(t)
      if (day.getDay() === 0 || day.getDay() === 6) continue // sin fines de semana
      const hour = rng.int(9, 17)
      const start = new Date(day.setHours(hour, 0, 0, 0))
      slots.push({ start, end: new Date(start.getTime() + 45 * 60_000) })
    }
    return ok(slots)
  },

  book: async ({ slot, attendees, title: _title }) =>
    ok({
      externalId: `cal-${crypto.randomUUID()}`,
      start: slot.start,
      end: slot.end,
      attendees,
      joinUrl: 'https://meet.example.com/demo',
      status: 'scheduled' as const,
    }),

  cancel: async () => ok(undefined),
}

export const mockAI: AIPort = {
  name: 'mock',
  summarize: async ({ text, maxWords = 40 }) =>
    ok(text.split(/\s+/).slice(0, maxWords).join(' ') + (text.split(/\s+/).length > maxWords ? '…' : '')),
  classify: async ({ labels }) => {
    const first = labels[0]
    return first
      ? ok({ label: first, confidence: 0.5 })
      : err(unavailableError('ai_no_labels', 'Hay que dar al menos una etiqueta para clasificar'))
  },
  suggestReply: async () =>
    ok('El adapter de IA está en modo mock: configurá AI_DRIVER para obtener sugerencias reales.'),
  scoreLead: async () => ok(50),
}

/** Almacenamiento en memoria: alcanza para desarrollo y para los tests. */
export function createMockStorage(): StoragePort {
  const files = new Map<string, { body: Uint8Array; contentType: string }>()

  return {
    name: 'mock',
    put: async ({ key, body, contentType }) => {
      files.set(key, { body, contentType })
      return ok({ key, url: `/api/archivos/${encodeURIComponent(key)}`, size: body.byteLength, contentType })
    },
    signedUrl: async (key) =>
      files.has(key)
        ? ok(`/api/archivos/${encodeURIComponent(key)}?firma=mock`)
        : err(unavailableError('file_not_found', 'El archivo no existe')),
    remove: async (key) => {
      files.delete(key)
      return ok(undefined)
    },
  }
}

/**
 * ARCA queda declarado sin driver (ADR-008). Este adapter existe para que el
 * registro pueda devolver algo tipado, y falla con un mensaje claro en vez de
 * fingir que factura.
 */
export const unavailableInvoicing: InvoicingPort = {
  name: 'none',
  authorize: async () => err(unavailableError('invoicing_disabled', 'La facturación electrónica no está habilitada')),
  lastAuthorized: async () => err(unavailableError('invoicing_disabled', 'La facturación electrónica no está habilitada')),
  status: async () => err(unavailableError('invoicing_disabled', 'La facturación electrónica no está habilitada')),
}

export { createRng, type Rng } from './random'
