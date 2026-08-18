import { withSystem, withTenant } from '@/core/db/tenant'
import { publish } from '@/core/events'
import { loggerFor } from '@/core/logger'
import { systemActorFor } from '@/core/rbac/system'
import { type Result, ok } from '@/core/result'
import type { InboundEvent, InboundMessage, MessagingPort } from '@/integrations/_ports'
import { previewOf, statusOnInbound, type MessageKind } from '../domain/conversation'
import { messageReceived } from '../events'
import type { Directory, InboxRepository } from './repository'

const log = loggerFor('inbox')

export type ReceiveDeps = {
  repository: InboxRepository
  directory: Directory
  messaging: MessagingPort
}

export type ReceiveSummary = { procesados: number; ignorados: number; duplicados: number }

/**
 * Entrada de mensajes desde el proveedor.
 *
 * **El único camino de un mensaje del mundo exterior a la base.** Corre sin
 * sesión: lo dispara un webhook, no una persona.
 *
 * Tres cosas que definen este caso de uso:
 *
 *  1. **El tenant se resuelve por el nombre de la instancia**, que es lo único
 *     que trae el proveedor para identificarse. Si no corresponde a ningún canal
 *     conocido, el evento se descarta: no hay a quién dárselo.
 *  2. **Es idempotente.** Evolution reentrega, y con dos entregas del mismo
 *     mensaje el hilo mostraría todo dos veces. La garantía está en el índice
 *     único de `external_id`, no en una comprobación previa que perdería la
 *     carrera contra la entrega paralela.
 *  3. **Nada de lo que llegue puede tumbarlo.** Un evento que falla se registra
 *     y se sigue con el resto: un mensaje raro no puede impedir que entren los
 *     otros diecinueve del lote.
 */
export function receiveEvents(deps: ReceiveDeps) {
  return async (input: { headers: Record<string, string>; rawBody: string }): Promise<Result<ReceiveSummary>> => {
    const parsed = deps.messaging.parseWebhook(input)
    if (!parsed.ok) return parsed

    const resumen: ReceiveSummary = { procesados: 0, ignorados: 0, duplicados: 0 }

    for (const evento of parsed.value) {
      try {
        await aplicar(deps, evento, resumen)
      } catch (error) {
        // Se registra y se sigue: el resto del lote no tiene la culpa.
        log.error('No se pudo procesar un evento entrante', { type: evento.type, error })
        resumen.ignorados += 1
      }
    }

    return ok(resumen)
  }
}

async function aplicar(deps: ReceiveDeps, evento: InboundEvent, resumen: ReceiveSummary): Promise<void> {
  if (evento.type === 'ignored') {
    resumen.ignorados += 1
    return
  }

  const instancia = evento.type === 'message' ? evento.message.channelKey : evento.channelKey

  // El canal vive fuera del alcance de un tenant hasta que se sabe cuál es: por
  // eso este paso, y sólo éste, corre con privilegios de sistema.
  const canal = await withSystem((tx) => deps.repository.findChannelByInstance(tx, instancia))

  if (!canal) {
    log.warn('Llegó un evento de una instancia que no está registrada', { instancia })
    resumen.ignorados += 1
    return
  }

  switch (evento.type) {
    case 'message':
      await guardarMensaje(deps, canal, evento.message, resumen)
      return
    case 'status':
      await withTenant({ tenantId: canal.tenantId, userId: null }, (tx) =>
        deps.repository.updateMessageStatus(tx, evento.externalId, traducirEstado(evento.status)),
      )
      resumen.procesados += 1
      return
    case 'connection':
      await withTenant({ tenantId: canal.tenantId, userId: null }, (tx) =>
        deps.repository.updateChannel(tx, canal.id, {
          active: evento.connected,
          lastSeenAt: new Date(),
          ...(evento.phoneNumber ? { phoneNumber: evento.phoneNumber } : {}),
        }),
      )
      resumen.procesados += 1
  }
}

type Canal = Awaited<ReturnType<InboxRepository['findChannelByInstance']>> & object

async function guardarMensaje(
  deps: ReceiveDeps,
  canal: Canal,
  mensaje: InboundMessage,
  resumen: ReceiveSummary,
): Promise<void> {
  const actor = await withSystem((tx) => systemActorFor(tx, canal.tenantId))

  /**
   * El contacto se resuelve por fuera de la transacción del inbox: vive en otro
   * módulo y se le habla por su superficie pública (P2).
   *
   * Sin teléfono no hay contacto —WhatsApp lo oculta detrás del identificador
   * enlazado— y la conversación queda sin ficha. Se puede atender igual: la
   * lista muestra el nombre que reporta WhatsApp. Inventar un contacto con un
   * identificador opaco como teléfono ensuciaría el CRM con números falsos.
   */
  const contactId =
    mensaje.phone === null
      ? null
      : await deps.directory.resolveByPhone(actor, { phone: mensaje.phone, name: mensaje.displayName })

  const kind = traducirTipo(mensaje.kind)
  const preview = previewOf({ kind, body: mensaje.body })
  const entrante = mensaje.direction === 'inbound'

  await withTenant({ tenantId: canal.tenantId, userId: actor.userId }, async (tx) => {
    const existente = await deps.repository.findConversationByExternalId(tx, canal.id, mensaje.conversationKey)

    const conversacion =
      existente ??
      (await deps.repository.insertConversation(tx, canal.tenantId, {
        channelId: canal.id,
        externalId: mensaje.conversationKey,
        contactId,
        pushName: mensaje.displayName,
      }))

    const { message, created } = await deps.repository.insertMessage(tx, canal.tenantId, {
      conversationId: conversacion.id,
      externalId: mensaje.externalId,
      direction: entrante ? 'entrante' : 'saliente',
      kind,
      body: mensaje.body,
      mediaUrl: mensaje.mediaUrl,
      mediaMime: mensaje.mediaMime,
      mediaName: mensaje.mediaName,
      raw: mensaje.raw,
      authorId: null,
      status: entrante ? 'entregado' : 'enviado',
      sentAt: mensaje.occurredAt,
    })

    if (!created) {
      // Reentrega del mismo mensaje: ya estaba, no se toca nada más.
      resumen.duplicados += 1
      return
    }

    await deps.repository.updateConversation(tx, conversacion.id, {
      // Lo que mandó el dueño desde su teléfono no deja la conversación
      // esperando respuesta: ya la respondió.
      status: entrante ? statusOnInbound() : 'abierta',
      contactId: conversacion.contactId ?? contactId,
      pushName: mensaje.displayName ?? conversacion.pushName,
      lastMessageAt: mensaje.occurredAt,
      lastMessagePreview: preview,
      ...(entrante
        ? { lastInboundAt: mensaje.occurredAt, unreadCount: conversacion.unreadCount + 1 }
        : { unreadCount: 0 }),
    })

    if (entrante) {
      await publish(tx, messageReceived, {
        tenantId: canal.tenantId,
        aggregateId: conversacion.id,
        actorId: null,
        payload: {
          conversationId: conversacion.id,
          messageId: message.id,
          contactId: conversacion.contactId ?? contactId,
          channel: canal.displayName,
          preview,
          firstContact: existente === null,
        },
      })
    }

    resumen.procesados += 1
  })
}

/** El puerto habla en inglés y el dominio en castellano. Acá se cruzan. */
const TIPOS: Record<InboundMessage['kind'], MessageKind> = {
  text: 'texto',
  image: 'imagen',
  audio: 'audio',
  video: 'video',
  document: 'documento',
  location: 'ubicacion',
  contact: 'contacto',
  sticker: 'sticker',
  unknown: 'desconocido',
}

const traducirTipo = (kind: InboundMessage['kind']): MessageKind => TIPOS[kind]

const ESTADOS = {
  queued: 'pendiente',
  sent: 'enviado',
  delivered: 'entregado',
  read: 'leido',
  failed: 'fallido',
} as const

const traducirEstado = (status: keyof typeof ESTADOS) => ESTADOS[status]
