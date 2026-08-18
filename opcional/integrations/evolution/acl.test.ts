import { describe, expect, it } from 'vitest'
import { parseEvolutionPayload } from './acl'
import { isPersonalChat, jidFromPhone, jidKind, phoneFromJid } from './jid'

/**
 * Tests de la capa anticorrupción.
 *
 * Los payloads son la forma real que manda Evolution API. Si el proveedor
 * cambia, estos tests son el lugar donde se ve — y no la bandeja en producción.
 */

const sobre = (event: string, data: unknown, instance = 'juli') => JSON.stringify({ event, instance, data })

const entrante = (message: unknown, extra: Record<string, unknown> = {}) =>
  sobre('messages.upsert', {
    key: { remoteJid: '5491122334455@s.whatsapp.net', fromMe: false, id: '3EB0C1' },
    pushName: 'Juan Pérez',
    message,
    messageTimestamp: 1_786_000_000,
    ...extra,
  })

function unicoMensaje(raw: string) {
  const eventos = parseEvolutionPayload(raw)
  const primero = eventos[0]
  if (primero?.type !== 'message') throw new Error(`se esperaba un mensaje, llegó: ${JSON.stringify(eventos)}`)
  return primero.message
}

describe('JID', () => {
  it('distingue persona, grupo y estado', () => {
    expect(jidKind('5491122334455@s.whatsapp.net')).toBe('individual')
    expect(jidKind('120363001234567890@g.us')).toBe('grupo')
    expect(jidKind('status@broadcast')).toBe('estado')
  })

  it('saca el teléfono en E.164', () => {
    expect(phoneFromJid('5491122334455@s.whatsapp.net')).toBe('+5491122334455')
  })

  it('ignora el sufijo de dispositivo vinculado', () => {
    // Sin esto, la misma persona abre un hilo nuevo por cada aparato que use.
    expect(phoneFromJid('5491122334455:12@s.whatsapp.net')).toBe('+5491122334455')
  })

  it('un grupo no tiene teléfono', () => {
    expect(phoneFromJid('120363001234567890@g.us')).toBeNull()
  })

  it('arma el JID para mandar', () => {
    expect(jidFromPhone('+54 9 11 2233-4455')).toBe('5491122334455@s.whatsapp.net')
  })
})

describe('mensajes entrantes', () => {
  it('lee un texto suelto', () => {
    const m = unicoMensaje(entrante({ conversation: 'Hola, quiero info' }))

    expect(m).toMatchObject({
      channelKey: 'juli',
      externalId: '3EB0C1',
      phone: '+5491122334455',
      displayName: 'Juan Pérez',
      direction: 'inbound',
      kind: 'text',
      body: 'Hola, quiero info',
    })
  })

  it('lee un texto con formato o cita, que WhatsApp guarda en otro lado', () => {
    // Es el mismo mensaje para quien lo escribió, así que es el mismo acá.
    const m = unicoMensaje(entrante({ extendedTextMessage: { text: 'Te paso el link' } }))
    expect(m.kind).toBe('text')
    expect(m.body).toBe('Te paso el link')
  })

  it('lee una imagen con epígrafe', () => {
    const m = unicoMensaje(
      entrante({ imageMessage: { caption: 'mirá', url: 'https://mmg.whatsapp.net/x', mimetype: 'image/jpeg' } }),
    )
    expect(m).toMatchObject({ kind: 'image', body: 'mirá', mediaMime: 'image/jpeg' })
  })

  it('lee un audio sin epígrafe', () => {
    const m = unicoMensaje(entrante({ audioMessage: { url: 'https://mmg.whatsapp.net/a', mimetype: 'audio/ogg' } }))
    expect(m).toMatchObject({ kind: 'audio', body: null })
  })

  it('lee un documento con su nombre', () => {
    const m = unicoMensaje(entrante({ documentMessage: { fileName: 'factura.pdf', mimetype: 'application/pdf' } }))
    expect(m).toMatchObject({ kind: 'document', mediaName: 'factura.pdf' })
  })

  it('lee una ubicación', () => {
    const m = unicoMensaje(entrante({ locationMessage: { degreesLatitude: -34.6, degreesLongitude: -58.4 } }))
    expect(m).toMatchObject({ kind: 'location', body: '-34.6, -58.4' })
  })

  it('un tipo que no conoce no rompe: queda como desconocido', () => {
    // Es la razón de ser del ACL. WhatsApp agrega tipos y no podemos caernos.
    const m = unicoMensaje(entrante({ pollCreationMessageV3: { name: 'encuesta' } }))
    expect(m.kind).toBe('unknown')
  })

  it('lo que mandó el dueño desde su teléfono entra como saliente', () => {
    // El equipo tiene que ver lo que ya se respondió por fuera de Órbita.
    const raw = sobre('messages.upsert', {
      key: { remoteJid: '5491122334455@s.whatsapp.net', fromMe: true, id: 'ABC' },
      message: { conversation: 'ya te contesto' },
      messageTimestamp: 1_786_000_000,
    })
    expect(unicoMensaje(raw).direction).toBe('outbound')
  })

  it('convierte el timestamp de segundos a fecha', () => {
    const m = unicoMensaje(entrante({ conversation: 'hola' }))
    expect(m.occurredAt.toISOString()).toBe(new Date(1_786_000_000 * 1000).toISOString())
  })

  it('acepta un lote de mensajes', () => {
    const raw = sobre('messages.upsert', [
      { key: { remoteJid: '5491122334455@s.whatsapp.net', id: 'A' }, message: { conversation: 'uno' } },
      { key: { remoteJid: '5491133445566@s.whatsapp.net', id: 'B' }, message: { conversation: 'dos' } },
    ])
    const eventos = parseEvolutionPayload(raw)
    expect(eventos.filter((e) => e.type === 'message')).toHaveLength(2)
  })
})

describe('lo que se ignora', () => {
  it('los grupos no entran a la bandeja', () => {
    // Si entraran, cada grupo del que participa el número la inundaría.
    const raw = sobre('messages.upsert', {
      key: { remoteJid: '120363001234567890@g.us', id: 'G1' },
      message: { conversation: 'hola grupo' },
    })
    expect(parseEvolutionPayload(raw)[0]).toMatchObject({ type: 'ignored' })
  })

  it('los estados tampoco', () => {
    const raw = sobre('messages.upsert', { key: { remoteJid: 'status@broadcast', id: 'S1' }, message: {} })
    expect(parseEvolutionPayload(raw)[0]).toMatchObject({ type: 'ignored' })
  })

  it('un evento que no manejamos se ignora con su motivo', () => {
    const evento = parseEvolutionPayload(sobre('presence.update', {}))[0]
    expect(evento).toMatchObject({ type: 'ignored' })
    if (evento?.type === 'ignored') expect(evento.reason).toContain('presence.update')
  })

  it('un cuerpo que no es JSON no lanza', () => {
    // Un 500 acá hace que el proveedor reintente en loop para siempre.
    expect(parseEvolutionPayload('<html>502 Bad Gateway</html>')).toEqual([
      { type: 'ignored', reason: 'cuerpo que no es JSON' },
    ])
  })

  it('un evento sin instancia se ignora: no se sabe de quién es', () => {
    expect(parseEvolutionPayload(JSON.stringify({ event: 'messages.upsert', data: {} }))[0]).toMatchObject({
      type: 'ignored',
    })
  })
})

describe('acuses y conexión', () => {
  it('traduce el acuse de entrega', () => {
    const raw = sobre('messages.update', { key: { id: '3EB0C1' }, status: 'DELIVERY_ACK' })
    expect(parseEvolutionPayload(raw)[0]).toEqual({
      type: 'status',
      channelKey: 'juli',
      externalId: '3EB0C1',
      status: 'delivered',
    })
  })

  it('traduce el acuse de lectura', () => {
    const raw = sobre('messages.update', { key: { id: 'X' }, status: 'READ' })
    expect(parseEvolutionPayload(raw)[0]).toMatchObject({ status: 'read' })
  })

  it('lee la conexión del número', () => {
    const raw = sobre('connection.update', { state: 'open', wuid: '5491100000000@s.whatsapp.net' })
    expect(parseEvolutionPayload(raw)[0]).toEqual({
      type: 'connection',
      channelKey: 'juli',
      connected: true,
      phoneNumber: '+5491100000000',
    })
  })

  it('una desconexión se reporta como tal', () => {
    const raw = sobre('connection.update', { state: 'close' })
    expect(parseEvolutionPayload(raw)[0]).toMatchObject({ type: 'connection', connected: false })
  })
})

/**
 * Identificador enlazado (`@lid`).
 *
 * Es el bug que rompió el primer envío real: WhatsApp dejó de mandar el teléfono
 * y el ACL trataba los dígitos del LID como si lo fueran. Órbita le pidió a
 * Evolution que le escribiera a un número que no existe, y el proveedor
 * respondió exactamente eso: `exists: false`.
 */
describe('identificador enlazado', () => {
  const conLid = (extra: Record<string, unknown> = {}) =>
    sobre('messages.upsert', {
      key: { remoteJid: '57449532923976@lid', fromMe: false, id: 'LID-1', ...extra },
      pushName: 'Sin número',
      message: { conversation: 'hola' },
      messageTimestamp: 1_786_000_000,
    })

  it('un @lid sigue siendo una conversación con una persona', () => {
    expect(jidKind('57449532923976@lid')).toBe('enlazado')
    expect(isPersonalChat('57449532923976@lid')).toBe(true)
  })

  it('los dígitos de un @lid NO son un teléfono', () => {
    expect(phoneFromJid('57449532923976@lid')).toBeNull()
  })

  it('el mensaje entra igual, pero sin teléfono', () => {
    const m = unicoMensaje(conLid())
    expect(m.conversationKey).toBe('57449532923976@lid')
    expect(m.phone).toBeNull()
    expect(m.body).toBe('hola')
  })

  it('guarda el sobre cuando no pudo resolver el teléfono', () => {
    // Es el único caso en que hace falta poder mirar qué mandó el proveedor.
    expect(unicoMensaje(conLid()).raw).not.toBeNull()
  })

  it('si el proveedor manda el número aparte, lo usa', () => {
    const m = unicoMensaje(conLid({ senderPn: '5493812136248@s.whatsapp.net' }))
    expect(m.phone).toBe('+5493812136248')
    // Con teléfono resuelto no hace falta guardar el sobre.
    expect(m.raw).toBeNull()
  })

  it('también lo busca en el campo alternativo de las versiones nuevas', () => {
    expect(unicoMensaje(conLid({ remoteJidAlt: '5493812136248@s.whatsapp.net' })).phone).toBe('+5493812136248')
  })
})
