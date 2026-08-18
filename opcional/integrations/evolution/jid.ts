/**
 * El identificador de WhatsApp (JID) y su traducción a un teléfono.
 *
 * Vive en el adapter y no en el dominio a propósito: `5491122334455@s.whatsapp.net`
 * es un detalle del protocolo de WhatsApp. El día que entre Instagram, el
 * dominio no se entera de que existió este formato.
 */

/** Conversación con una persona, con el teléfono a la vista. */
const INDIVIDUAL = '@s.whatsapp.net'
/** Grupo. */
const GROUP = '@g.us'
/** Estados ("historias"). Nunca es una conversación. */
const BROADCAST = 'status@broadcast'

/**
 * Identificador enlazado.
 *
 * WhatsApp lo introdujo para **no exponer el teléfono** de quien escribe: el
 * hilo llega como `57449532923976@lid` y esos dígitos no son un número, son un
 * identificador opaco. Tratarlos como teléfono es pedirle al proveedor que le
 * escriba a alguien que no existe — y eso es exactamente lo que responde:
 * `exists: false`.
 */
const LINKED = '@lid'

export type JidKind = 'individual' | 'enlazado' | 'grupo' | 'estado' | 'desconocido'

export function jidKind(jid: string): JidKind {
  const limpio = jid.trim().toLowerCase()
  if (limpio === BROADCAST || limpio.endsWith('@broadcast')) return 'estado'
  if (limpio.endsWith(GROUP)) return 'grupo'
  if (limpio.endsWith(LINKED)) return 'enlazado'
  if (limpio.endsWith(INDIVIDUAL)) return 'individual'
  return 'desconocido'
}

/** `true` si el JID corresponde a una conversación con una persona. */
export function isPersonalChat(jid: string): boolean {
  const kind = jidKind(jid)
  return kind === 'individual' || kind === 'enlazado'
}

/**
 * Teléfono en E.164 a partir de un JID, o `null` si el JID no lleva uno.
 *
 * Devuelve `null` para los `@lid`: no contienen un teléfono, y sacarlo a la
 * fuerza produce un número inventado.
 *
 * WhatsApp agrega a veces un sufijo de dispositivo (`…:12@s.whatsapp.net`)
 * cuando la persona escribe desde un dispositivo vinculado. Sin sacarlo, el
 * mismo humano abre una conversación nueva por cada aparato que use.
 */
export function phoneFromJid(jid: string): string | null {
  if (jidKind(jid) !== 'individual') return null

  const usuario = jid.split('@')[0]?.split(':')[0]?.trim()
  if (!usuario) return null

  const digitos = usuario.replace(/\D/g, '')
  return digitos.length >= 8 ? `+${digitos}` : null
}

/** JID a partir de un teléfono. Para empezar una conversación. */
export function jidFromPhone(phone: string): string {
  const digitos = phone.replace(/\D/g, '')
  return `${digitos}${INDIVIDUAL}`
}
