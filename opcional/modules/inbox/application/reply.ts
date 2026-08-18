import { withTenant } from '@/core/db/tenant'
import { publish } from '@/core/events'
import { type Actor, requirePermission } from '@/core/rbac'
import { type Result, err, notFoundError, ok, ruleViolation, validationError } from '@/core/result'
import type { MessagingPort } from '@/integrations/_ports'
import { canReply, previewOf, statusOnReply } from '../domain/conversation'
import { conversationAssigned, conversationResolved, messageSent } from '../events'
import type { Channel, Directory, InboxRepository, MessageRecord } from './repository'

export type ReplyDeps = {
  repository: InboxRepository
  directory: Directory
  messaging: MessagingPort
}

const MAX_LENGTH = 4096

function validarTexto(body: string): Result<string> {
  const texto = body.trim()

  if (texto.length === 0) {
    return err(validationError('empty_message', 'Escribí el mensaje', { fields: { body: 'No puede quedar vacío' } }))
  }
  if (texto.length > MAX_LENGTH) {
    return err(
      validationError('message_too_long', `El mensaje no puede superar los ${MAX_LENGTH} caracteres`, {
        fields: { body: 'Demasiado largo' },
      }),
    )
  }

  return ok(texto)
}

/** Devuelve el destinatario, o el motivo por el que no se le puede escribir. */
function verificarEnvio(input: { channelActive: boolean; optedOut: boolean; destino: string }): Result<string> {
  if (!canReply({ channelActive: input.channelActive, contactOptedOut: input.optedOut })) {
    return err(
      ruleViolation(
        'cannot_reply',
        input.optedOut ? 'Esta persona pidió no recibir más mensajes.' : 'El número de WhatsApp está desconectado.',
      ),
    )
  }

  if (!input.destino) return err(ruleViolation('no_address', 'No se sabe a quién escribirle.'))
  return ok(input.destino)
}

/**
 * Responder.
 *
 * El orden importa: **primero sale el mensaje y después se guarda.** Al revés,
 * un fallo del proveedor dejaría en el hilo un mensaje que la persona nunca
 * recibió, y quien atiende creería que ya contestó. Es el peor error posible en
 * una bandeja compartida, así que se prefiere el riesgo opuesto —que salga y no
 * quede registrado— que además el webhook corrige solo cuando el proveedor
 * devuelve el eco del mensaje.
 */
export function sendMessage(deps: ReplyDeps) {
  return async (
    actor: Actor,
    input: { conversationId: string; body: string },
  ): Promise<Result<{ message: MessageRecord }>> => {
    const allowed = requirePermission(actor, 'inbox:responder')
    if (!allowed.ok) return allowed

    const validado = validarTexto(input.body)
    if (!validado.ok) return validado
    const texto = validado.value

    const contexto = await cargarContexto(deps, actor, input.conversationId)
    if (!contexto.ok) return contexto

    const { conversation, channel, destino } = contexto.value

    const enviado = await deps.messaging.send({ kind: 'text', to: destino, body: texto })
    if (!enviado.ok) return enviado

    return registrarEnvio(deps, { actor, conversation, channelName: channel.displayName, texto, enviado: enviado.value })
  }
}

/**
 * Junta todo lo que hace falta para poder mandar, y decide si se puede.
 *
 * Termina de un lado o del otro: o devuelve la conversación con el número al que
 * escribirle, o el motivo por el que no corresponde escribir.
 */
async function cargarContexto(
  deps: ReplyDeps,
  actor: Actor,
  conversationId: string,
): Promise<Result<{ conversation: Conversation; channel: Channel; destino: string }>> {
  const datos = await withTenant({ tenantId: actor.tenantId, userId: actor.userId }, async (tx) => {
    const conversation = await deps.repository.findConversation(tx, conversationId)
    if (!conversation) return null

    const canales = await deps.repository.listChannels(tx)
    return { conversation, channel: canales.find((c) => c.id === conversation.channelId) ?? null }
  })

  if (!datos?.channel) return err(notFoundError('conversation_not_found', 'Esa conversación no existe'))

  const { conversation, channel } = datos
  const contactId = conversation.contactId
  const contactos = await deps.directory.byIds(actor, contactId ? [contactId] : [])
  const contacto = contactId ? contactos.get(contactId) : undefined

  const permitido = verificarEnvio({
    channelActive: channel.active,
    optedOut: contacto?.optedOut ?? false,
    /**
     * **Se responde al hilo, no al teléfono.**
     *
     * `externalId` es el identificador con el que el proveedor conoce la
     * conversación y el único que siempre está. Cuando WhatsApp oculta el número
     * detrás de un identificador enlazado, el teléfono directamente no existe:
     * intentar reconstruirlo produce un número inventado y el proveedor
     * responde `exists: false`.
     */
    destino: conversation.externalId,
  })
  if (!permitido.ok) return permitido

  return ok({ conversation, channel, destino: permitido.value })
}

type Conversation = NonNullable<Awaited<ReturnType<InboxRepository['findConversation']>>>

/**
 * Deja constancia de lo que ya salió.
 *
 * Está separado del envío porque en este punto el mensaje **ya está en el
 * teléfono de la otra persona**: lo que pase acá no puede cambiar eso, sólo
 * registrar mejor o peor que ocurrió.
 */
async function registrarEnvio(
  deps: ReplyDeps,
  input: {
    actor: Actor
    conversation: Conversation
    channelName: string
    texto: string
    enviado: { messageId: string; sentAt: Date }
  },
): Promise<Result<{ message: MessageRecord }>> {
  const { actor, conversation, texto, enviado } = input
  const preview = previewOf({ kind: 'texto', body: texto })

  return withTenant({ tenantId: actor.tenantId, userId: actor.userId }, async (tx) => {
    const { message } = await deps.repository.insertMessage(tx, actor.tenantId, {
      conversationId: conversation.id,
      // Vacío si el proveedor no devolvió id: se guarda igual, sin correlación.
      externalId: enviado.messageId || null,
      direction: 'saliente',
      kind: 'texto',
      body: texto,
      mediaUrl: null,
      mediaMime: null,
      mediaName: null,
      raw: null,
      authorId: actor.userId,
      status: 'enviado',
      sentAt: enviado.sentAt,
    })

    await deps.repository.updateConversation(tx, conversation.id, {
      status: statusOnReply(conversation.status),
      // Responder es hacerse cargo: si no la tomó nadie, queda de quien contestó.
      assigneeId: conversation.assigneeId ?? actor.userId,
      lastMessageAt: enviado.sentAt,
      lastMessagePreview: preview,
      unreadCount: 0,
    })

    await publish(tx, messageSent, {
      tenantId: actor.tenantId,
      aggregateId: conversation.id,
      actorId: actor.userId,
      payload: {
        conversationId: conversation.id,
        messageId: message.id,
        contactId: conversation.contactId,
        channel: input.channelName,
        preview,
      },
    })

    return ok({ message })
  })
}

/** Tomar una conversación, pasársela a alguien o soltarla (`assigneeId: null`). */
export function assignConversation(deps: ReplyDeps) {
  return async (actor: Actor, input: { conversationId: string; assigneeId: string | null }): Promise<Result<void>> => {
    const allowed = requirePermission(actor, 'inbox:asignar')
    if (!allowed.ok) return allowed

    return withTenant({ tenantId: actor.tenantId, userId: actor.userId }, async (tx) => {
      const actualizada = await deps.repository.updateConversation(tx, input.conversationId, {
        assigneeId: input.assigneeId,
      })
      if (!actualizada) return err(notFoundError('conversation_not_found', 'Esa conversación no existe'))

      await publish(tx, conversationAssigned, {
        tenantId: actor.tenantId,
        aggregateId: input.conversationId,
        actorId: actor.userId,
        payload: { conversationId: input.conversationId, assigneeId: input.assigneeId },
      })

      return ok(undefined)
    })
  }
}

/** Cerrar o reabrir a mano. Un mensaje entrante reabre solo (ver el dominio). */
export function setConversationStatus(deps: ReplyDeps) {
  return async (
    actor: Actor,
    input: { conversationId: string; status: 'pendiente' | 'abierta' | 'resuelta' },
  ): Promise<Result<void>> => {
    const allowed = requirePermission(actor, 'inbox:responder')
    if (!allowed.ok) return allowed

    return withTenant({ tenantId: actor.tenantId, userId: actor.userId }, async (tx) => {
      const actualizada = await deps.repository.updateConversation(tx, input.conversationId, {
        status: input.status,
        ...(input.status === 'resuelta' ? { unreadCount: 0 } : {}),
      })
      if (!actualizada) return err(notFoundError('conversation_not_found', 'Esa conversación no existe'))

      if (input.status === 'resuelta') {
        await publish(tx, conversationResolved, {
          tenantId: actor.tenantId,
          aggregateId: input.conversationId,
          actorId: actor.userId,
          payload: { conversationId: input.conversationId, contactId: actualizada.contactId },
        })
      }

      return ok(undefined)
    })
  }
}

/** Marca la conversación como leída al abrirla. Sólo dentro de Órbita. */
export function markRead(deps: ReplyDeps) {
  return async (actor: Actor, conversationId: string): Promise<Result<void>> => {
    const allowed = requirePermission(actor, 'inbox:ver')
    if (!allowed.ok) return allowed

    await withTenant({ tenantId: actor.tenantId, userId: actor.userId }, (tx) =>
      deps.repository.updateConversation(tx, conversationId, { unreadCount: 0 }),
    )

    return ok(undefined)
  }
}
