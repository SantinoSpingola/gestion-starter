import { createHash, timingSafeEqual } from 'node:crypto'
import { env } from '@/core/config/env'
import { loggerFor } from '@/core/logger'
import { type Result, err, ok, unavailableError, unauthorizedError } from '@/core/result'
import type { InboundEvent, MessagingPort, OutboundMessage, SentMessage } from '@/integrations/_ports'
import { parseEvolutionPayload } from './acl'
import { jidFromPhone } from './jid'

/**
 * Adapter de Evolution API.
 *
 * Evolution habla el protocolo de WhatsApp Web (no la Cloud API oficial de
 * Meta), y eso cambia dos cosas de fondo:
 *
 *  - **No hay ventana de 24 h ni plantillas aprobadas.** Se puede escribir
 *    cuando se quiera. `canSendFreeform` devuelve siempre `true` y no es una
 *    simplificación: es la verdad de este proveedor.
 *  - **No firma sus webhooks.** No hay HMAC que verificar, así que la
 *    autenticidad se sostiene con un token nuestro que se configura en la URL
 *    del webhook y se compara acá.
 */

const log = loggerFor('evolution')

const TIMEOUT_MS = 15_000

type Config = { baseUrl: string; apiKey: string; instance: string; webhookToken: string | null }

function config(): Config | null {
  const c = env()
  if (!c.EVOLUTION_API_URL || !c.EVOLUTION_API_KEY || !c.EVOLUTION_INSTANCE) return null

  return {
    // Sin barra final: se concatena con rutas que empiezan con barra.
    baseUrl: c.EVOLUTION_API_URL.replace(/\/+$/, ''),
    apiKey: c.EVOLUTION_API_KEY,
    /**
     * El nombre viaja en el path, y puede tener espacios ("DEMO BOT ARGENSYS").
     * Se codifica acá una sola vez: hacerlo en cada llamada es la clase de cosa
     * que se olvida en la quinta.
     */
    instance: encodeURIComponent(c.EVOLUTION_INSTANCE),
    webhookToken: c.EVOLUTION_WEBHOOK_TOKEN ?? null,
  }
}

async function post(path: string, body: unknown): Promise<Result<Record<string, unknown>>> {
  const c = config()
  if (!c) return err(unavailableError('evolution_not_configured', 'WhatsApp no está configurado.'))

  try {
    const response = await fetch(`${c.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: c.apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    const texto = await response.text()

    if (!response.ok) {
      log.error('Evolution rechazó la llamada', { path, status: response.status, detail: texto.slice(0, 500) })
      return err(
        unavailableError(
          'evolution_rejected',
          response.status === 401 || response.status === 403
            ? 'WhatsApp rechazó las credenciales.'
            : `WhatsApp respondió con un error (${response.status}).`,
        ),
      )
    }

    try {
      return ok(JSON.parse(texto) as Record<string, unknown>)
    } catch {
      // Respuesta vacía o no-JSON con 2xx: la llamada salió bien igual.
      return ok({})
    }
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    log.error('No se pudo contactar a Evolution', { path, error })

    return err(
      unavailableError(
        'evolution_unreachable',
        timedOut
          ? 'WhatsApp tardó demasiado en responder. El mensaje puede haber salido igual.'
          : 'No se pudo contactar al servicio de WhatsApp.',
      ),
    )
  }
}

/**
 * El destinatario tal como lo quiere Evolution.
 *
 * Si ya viene un JID (`…@lid`, `…@s.whatsapp.net`) se manda **tal cual**: es el
 * identificador con el que el proveedor conoce la conversación. Reducirlo a
 * dígitos es lo que hacía que un identificador enlazado terminara como un
 * número inexistente.
 *
 * Si viene un teléfono, se le sacan el `+` y los separadores, que es el formato
 * que Evolution espera.
 */
const destinatario = (to: string): string => (to.includes('@') ? to : to.replace(/\D/g, ''))

export const evolutionMessaging: MessagingPort = {
  name: 'evolution',

  async send(message: OutboundMessage): Promise<Result<SentMessage>> {
    const c = config()
    if (!c) return err(unavailableError('evolution_not_configured', 'WhatsApp no está configurado.'))

    if (message.kind === 'template') {
      // Las plantillas son de la Cloud API. Con este proveedor se manda el
      // texto y ya; decir que "falló" sería confuso, decir que se mandó una
      // plantilla sería mentira.
      return err(
        unavailableError('evolution_no_templates', 'Este proveedor de WhatsApp no usa plantillas: mandá el texto directamente.'),
      )
    }

    const path =
      message.kind === 'text' ? `/message/sendText/${c.instance}` : `/message/sendMedia/${c.instance}`

    const body =
      message.kind === 'text'
        ? { number: destinatario(message.to), text: message.body }
        : {
            number: destinatario(message.to),
            mediatype: message.mediaType,
            media: message.url,
            caption: message.caption ?? '',
          }

    const result = await post(path, body)
    if (!result.ok) return result

    const key = result.value.key
    const messageId =
      typeof key === 'object' && key !== null && typeof (key as { id?: unknown }).id === 'string'
        ? (key as { id: string }).id
        : null

    if (!messageId) {
      // Salió, pero sin id no se puede correlacionar el acuse de entrega.
      log.warn('Evolution aceptó el mensaje sin devolver un identificador', { path })
    }

    return ok({ messageId: messageId ?? '', status: 'sent', sentAt: new Date() })
  },

  /** Ver el comentario de arriba: este proveedor no tiene ventana de 24 h. */
  canSendFreeform(): boolean {
    return true
  },

  async markRead(input): Promise<Result<void>> {
    const c = config()
    if (!c) return err(unavailableError('evolution_not_configured', 'WhatsApp no está configurado.'))

    const result = await post(`/chat/markMessageAsRead/${c.instance}`, {
      readMessages: [{ remoteJid: input.conversationKey, fromMe: false, id: input.messageId }],
    })

    return result.ok ? ok(undefined) : result
  },

  parseWebhook({ headers, rawBody }): Result<InboundEvent[]> {
    const c = config()

    // Sin token configurado no se acepta nada: el webhook es una URL pública y
    // cualquiera podría inyectar mensajes en la bandeja.
    if (!c?.webhookToken) {
      return err(unavailableError('evolution_webhook_not_configured', 'Falta configurar el token del webhook de WhatsApp.'))
    }

    const recibido = headers['x-orbita-token'] ?? headers['authorization']?.replace(/^Bearer\s+/i, '') ?? ''
    if (!sameSecret(recibido, c.webhookToken)) {
      return err(unauthorizedError('evolution_bad_token', 'Token del webhook inválido.'))
    }

    return ok(parseEvolutionPayload(rawBody))
  },

  conversationKeyFor(address: string): string {
    return jidFromPhone(address)
  },
}

/**
 * Comparación de tokens en tiempo constante.
 *
 * Se comparan los hashes y no los tokens: `timingSafeEqual` exige longitudes
 * iguales, y comparar longitudes primero ya filtra información.
 */
function sameSecret(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest()
  const hb = createHash('sha256').update(b).digest()
  return timingSafeEqual(ha, hb)
}
