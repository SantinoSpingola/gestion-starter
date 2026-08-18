import type { InboundEvent, InboundMessage, MessageMediaKind, MessageStatus } from '@/integrations/_ports'
import { isPersonalChat, jidKind, phoneFromJid } from './jid'

/**
 * Capa anticorrupción de Evolution API (P5).
 *
 * **Ésta es la frontera.** De acá para adentro nadie sabe que existe un campo
 * `extendedTextMessage`, ni que el timestamp viene en segundos, ni que el mismo
 * proveedor manda el texto en tres lugares distintos según cómo se haya escrito
 * el mensaje.
 *
 * Dos reglas que hacen a esto útil en vez de decorativo:
 *
 *  1. **Nunca lanza.** Un payload que no se entiende produce un evento
 *     `ignored` con el motivo. Un webhook que responde 500 hace que el
 *     proveedor reintente en loop, y un formato nuevo del proveedor no puede
 *     tirar abajo la bandeja.
 *  2. **Nada se valida "por las dudas".** Se lee sólo lo que se usa. Validar el
 *     payload entero contra un esquema estricto significa romperse cada vez que
 *     el proveedor agrega un campo, que es algo que hace seguido.
 */

/** Lo que se lee del sobre. Todo opcional: el proveedor cambia de versión. */
type Sobre = {
  event?: unknown
  instance?: unknown
  data?: unknown
}

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

const obj = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null

export function parseEvolutionPayload(rawBody: string): InboundEvent[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawBody)
  } catch {
    return [{ type: 'ignored', reason: 'cuerpo que no es JSON' }]
  }

  // Evolution puede mandar un evento o un lote.
  const sobres = Array.isArray(parsed) ? parsed : [parsed]
  return sobres.flatMap((sobre) => parseUno(obj(sobre)))
}

function parseUno(sobre: Sobre | null): InboundEvent[] {
  if (!sobre) return [{ type: 'ignored', reason: 'evento vacío' }]

  const evento = str(sobre.event)?.toLowerCase().replace(/_/g, '.')
  const instancia = str(sobre.instance)
  if (!instancia) return [{ type: 'ignored', reason: 'evento sin instancia' }]

  switch (evento) {
    case 'messages.upsert':
    case 'send.message':
      return datos(sobre.data).map((d) => mensaje(instancia, d))
    case 'messages.update':
      return datos(sobre.data).map((d) => estado(instancia, d))
    case 'connection.update':
      return [conexion(instancia, obj(sobre.data))]
    default:
      return [{ type: 'ignored', reason: `evento no manejado: ${evento ?? 'sin nombre'}` }]
  }
}

/** `data` puede venir como objeto o como arreglo según el evento. */
function datos(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.map(obj).filter((d): d is Record<string, unknown> => d !== null)
  const uno = obj(value)
  return uno ? [uno] : []
}

function mensaje(instancia: string, data: Record<string, unknown>): InboundEvent {
  const key = obj(data.key)
  const jid = str(key?.remoteJid)
  if (!jid) return { type: 'ignored', reason: 'mensaje sin remitente' }

  // Los grupos y los estados no son conversaciones del contact center: si
  // entraran, cada grupo del que participe el número inundaría la bandeja.
  if (!isPersonalChat(jid)) return { type: 'ignored', reason: `conversación de tipo ${jidKind(jid)}` }

  const externalId = str(key?.id)
  if (!externalId) return { type: 'ignored', reason: 'mensaje sin identificador' }

  const contenido = leerContenido(obj(data.message), str(data.messageType))
  const phone = telefonoDe(jid, key, data)

  const mensaje: InboundMessage = {
    channelKey: instancia,
    externalId,
    conversationKey: jid,
    phone,
    displayName: str(data.pushName),
    // `fromMe` marca lo que se mandó desde el teléfono del dueño. Entra igual:
    // el equipo tiene que ver lo que ya se respondió por fuera de Órbita.
    direction: key?.fromMe === true ? 'outbound' : 'inbound',
    ...contenido,
    occurredAt: momento(data.messageTimestamp),
    // Sin teléfono se guarda el sobre: es el único caso en que hace falta poder
    // mirar qué mandó el proveedor sin reproducir la conversación.
    raw: phone === null ? data : null,
  }

  return { type: 'message', message: mensaje }
}

/**
 * El teléfono real de quien escribe.
 *
 * Con identificador enlazado (`@lid`) el JID **no lleva el número**, y WhatsApp
 * lo manda —cuando lo manda— en un campo aparte que cambió de nombre entre
 * versiones. Se prueban los conocidos y, si ninguno está, se devuelve `null`:
 * inventar un número a partir del LID es lo que rompió el envío la primera vez.
 */
function telefonoDe(jid: string, key: Record<string, unknown> | null, data: Record<string, unknown>): string | null {
  const directo = phoneFromJid(jid)
  if (directo) return directo

  const candidatos = [
    str(key?.senderPn),
    str(key?.remoteJidAlt),
    str(key?.participantPn),
    str(key?.previousRemoteJid),
    str(data.senderPn),
    str(data.sender),
  ]

  for (const candidato of candidatos) {
    const telefono = candidato === null ? null : phoneFromJid(candidato)
    if (telefono) return telefono
  }

  return null
}

type Contenido = Pick<InboundMessage, 'kind' | 'body' | 'mediaUrl' | 'mediaMime' | 'mediaName'>

/**
 * El contenido del mensaje.
 *
 * WhatsApp guarda el texto en `conversation` si se escribió suelto y en
 * `extendedTextMessage.text` si tiene formato, cita o link. Es el mismo mensaje
 * para la persona que lo escribió, así que acá es el mismo mensaje.
 */
function leerContenido(message: Record<string, unknown> | null, messageType: string | null): Contenido {
  if (!message) return vacio(tipoDesde(messageType))

  const texto = str(message.conversation) ?? str(obj(message.extendedTextMessage)?.text)
  if (texto) return { kind: 'text', body: texto, mediaUrl: null, mediaMime: null, mediaName: null }

  return leerMedia(message) ?? leerUbicacion(message) ?? leerContacto(message) ?? vacio(tipoDesde(messageType))
}

const vacio = (kind: MessageMediaKind): Contenido => ({ kind, body: null, mediaUrl: null, mediaMime: null, mediaName: null })

function leerMedia(message: Record<string, unknown>): Contenido | null {
  for (const [clave, kind] of MEDIA) {
    const media = obj(message[clave])
    if (!media) continue

    return {
      kind,
      // El epígrafe es texto que escribió la persona: vale tanto como un mensaje.
      body: str(media.caption),
      mediaUrl: str(media.url),
      mediaMime: str(media.mimetype),
      mediaName: str(media.fileName) ?? str(media.title),
    }
  }
  return null
}

function leerUbicacion(message: Record<string, unknown>): Contenido | null {
  const ubicacion = obj(message.locationMessage)
  if (!ubicacion) return null

  const lat = ubicacion.degreesLatitude
  const lon = ubicacion.degreesLongitude
  const body = typeof lat === 'number' && typeof lon === 'number' ? `${lat}, ${lon}` : null

  return { ...vacio('location'), body }
}

function leerContacto(message: Record<string, unknown>): Contenido | null {
  const contacto = obj(message.contactMessage)
  if (!contacto && !obj(message.contactsArrayMessage)) return null

  return { ...vacio('contact'), body: str(contacto?.displayName) }
}

/** Claves de media de WhatsApp, en el orden en que conviene mirarlas. */
const MEDIA: readonly (readonly [string, MessageMediaKind])[] = [
  ['imageMessage', 'image'],
  ['videoMessage', 'video'],
  ['audioMessage', 'audio'],
  ['documentMessage', 'document'],
  ['documentWithCaptionMessage', 'document'],
  ['stickerMessage', 'sticker'],
]

function tipoDesde(messageType: string | null): MessageMediaKind {
  if (!messageType) return 'unknown'
  const encontrado = MEDIA.find(([clave]) => clave === messageType)
  return encontrado ? encontrado[1] : 'unknown'
}

/** Evolution manda segundos; JavaScript quiere milisegundos. */
function momento(value: unknown): Date {
  const segundos = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(segundos) || segundos <= 0) return new Date()

  // Algunas versiones ya mandan milisegundos. Un timestamp en segundos de una
  // fecha razonable no supera los 10 dígitos hasta el año 2286.
  const ms = segundos > 1e11 ? segundos : segundos * 1000
  return new Date(ms)
}

const ESTADOS: Record<string, MessageStatus> = {
  pending: 'queued',
  server_ack: 'sent',
  delivery_ack: 'delivered',
  read: 'read',
  played: 'read',
  error: 'failed',
}

function estado(instancia: string, data: Record<string, unknown>): InboundEvent {
  const externalId = str(obj(data.key)?.id) ?? str(data.keyId)
  const crudo = str(data.status)?.toLowerCase()
  const status = crudo ? ESTADOS[crudo] : undefined

  if (!externalId || !status) return { type: 'ignored', reason: `actualización de estado ilegible: ${crudo ?? 'sin estado'}` }
  return { type: 'status', channelKey: instancia, externalId, status }
}

function conexion(instancia: string, data: Record<string, unknown> | null): InboundEvent {
  const estado = str(data?.state)?.toLowerCase()
  return {
    type: 'connection',
    channelKey: instancia,
    connected: estado === 'open',
    phoneNumber: phoneFromJid(str(data?.wuid) ?? ''),
  }
}
