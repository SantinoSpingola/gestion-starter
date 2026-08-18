/**
 * Dominio del contact center: qué es una conversación y cómo se comporta.
 *
 * Puro y sin dependencias. Todo lo que decide el orden de la bandeja, cuándo una
 * conversación vuelve a estar pendiente y qué se lee en la lista vive acá, no
 * repartido entre la consulta SQL y el componente de React — que es donde
 * termina siempre, y donde nadie lo puede probar.
 */

export type ConversationStatus = 'pendiente' | 'abierta' | 'resuelta'
export type MessageDirection = 'entrante' | 'saliente'

export type MessageKind =
  | 'texto'
  | 'imagen'
  | 'audio'
  | 'video'
  | 'documento'
  | 'ubicacion'
  | 'contacto'
  | 'sticker'
  | 'desconocido'

export const CONVERSATION_STATUSES: readonly ConversationStatus[] = ['pendiente', 'abierta', 'resuelta']

export const STATUS_LABELS: Record<ConversationStatus, string> = {
  pendiente: 'Pendiente',
  abierta: 'En curso',
  resuelta: 'Resuelta',
}

/**
 * Qué se muestra en la lista cuando el mensaje no es texto.
 *
 * Sin esto, una conversación cuyo último mensaje es un audio aparece con la
 * línea vacía y parece rota.
 */
const KIND_PREVIEW: Record<Exclude<MessageKind, 'texto'>, string> = {
  imagen: 'Foto',
  audio: 'Audio',
  video: 'Video',
  documento: 'Documento',
  ubicacion: 'Ubicación',
  contacto: 'Contacto',
  sticker: 'Sticker',
  desconocido: 'Mensaje no soportado',
}

export const PREVIEW_LENGTH = 120

/** Una línea que representa al mensaje en la lista de conversaciones. */
export function previewOf(message: { kind: MessageKind; body: string | null }): string {
  if (message.kind !== 'texto') {
    const etiqueta = KIND_PREVIEW[message.kind]
    // Un adjunto puede venir con epígrafe: se prefiere el texto de la persona.
    const texto = message.body?.trim()
    return texto ? `${etiqueta}: ${truncate(texto, PREVIEW_LENGTH - etiqueta.length - 2)}` : etiqueta
  }

  const texto = message.body?.trim()
  return texto ? truncate(texto, PREVIEW_LENGTH) : 'Mensaje vacío'
}

function truncate(text: string, max: number): string {
  const plano = text.replace(/\s+/g, ' ')
  return plano.length <= max ? plano : `${plano.slice(0, max - 1).trimEnd()}…`
}

/**
 * Estado después de que entra un mensaje.
 *
 * **Una conversación resuelta que recibe un mensaje vuelve a estar pendiente.**
 * Es la regla que evita el modo de falla clásico de una bandeja compartida: si
 * cerrar fuera definitivo, alguien que escribe de nuevo tres días después queda
 * enterrado y nadie le contesta nunca.
 */
export function statusOnInbound(): ConversationStatus {
  return 'pendiente'
}

/** Estado después de que alguien del equipo responde: deja de esperarnos. */
export function statusOnReply(current: ConversationStatus): ConversationStatus {
  return current === 'resuelta' ? 'resuelta' : 'abierta'
}

export type InboxRow = {
  id: string
  status: ConversationStatus
  lastMessageAt: Date | null
  lastInboundAt: Date | null
  unreadCount: number
}

/**
 * Orden de la bandeja.
 *
 * No es "lo más reciente arriba", que es lo que haría una lista de chat. Esto es
 * una **cola de trabajo compartida**: primero lo que espera respuesta, y dentro
 * de eso el que hace más rato que espera. Ordenar por lo más reciente hunde
 * justamente a la persona que lleva dos horas sin que nadie le conteste.
 *
 * Las resueltas van al final, por actividad reciente: ahí sí lo último importa.
 */
const ORDEN: Record<ConversationStatus, number> = { pendiente: 0, abierta: 1, resuelta: 2 }

export function sortInbox<T extends InboxRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    if (ORDEN[a.status] !== ORDEN[b.status]) return ORDEN[a.status] - ORDEN[b.status]

    if (a.status === 'pendiente') {
      // El que más espera, primero.
      return time(a.lastInboundAt ?? a.lastMessageAt) - time(b.lastInboundAt ?? b.lastMessageAt)
    }
    return time(b.lastMessageAt) - time(a.lastMessageAt)
  })
}

function time(date: Date | null): number {
  return date === null ? 0 : date.getTime()
}

/** Minutos que hace que la persona espera respuesta. `null` si no espera nada. */
export function waitingMinutes(
  conversation: { status: ConversationStatus; lastInboundAt: Date | null },
  now: Date = new Date(),
): number | null {
  if (conversation.status !== 'pendiente' || conversation.lastInboundAt === null) return null
  return Math.max(0, Math.floor((now.getTime() - conversation.lastInboundAt.getTime()) / 60_000))
}

/** A partir de acá la espera se marca en rojo. Media hora sin contestar ya es tarde. */
export const WAITING_ALERT_MINUTES = 30

/**
 * Si una respuesta puede salir.
 *
 * Órbita no manda a quien pidió no recibir más mensajes, ni siquiera desde la
 * bandeja: el opt-out vale para todos los canales, no sólo para el correo.
 */
export function canReply(input: { channelActive: boolean; contactOptedOut: boolean }): boolean {
  return input.channelActive && !input.contactOptedOut
}
