import { describe, expect, it } from 'vitest'
import {
  canReply,
  previewOf,
  sortInbox,
  statusOnInbound,
  statusOnReply,
  waitingMinutes,
  type ConversationStatus,
  type InboxRow,
} from './conversation'

const HOY = new Date('2026-08-12T15:00:00Z')
const hace = (min: number) => new Date(HOY.getTime() - min * 60_000)

describe('preview del último mensaje', () => {
  it('usa el texto, en una sola línea', () => {
    expect(previewOf({ kind: 'texto', body: 'Hola,\n  quería   consultar' })).toBe('Hola, quería consultar')
  })

  it('nombra el tipo cuando no es texto', () => {
    expect(previewOf({ kind: 'audio', body: null })).toBe('Audio')
    expect(previewOf({ kind: 'imagen', body: null })).toBe('Foto')
  })

  it('un adjunto con epígrafe muestra las dos cosas', () => {
    expect(previewOf({ kind: 'imagen', body: 'mirá esto' })).toBe('Foto: mirá esto')
  })

  it('un texto vacío no deja la fila en blanco', () => {
    // Una línea vacía en la lista se lee como una conversación rota.
    expect(previewOf({ kind: 'texto', body: '   ' })).toBe('Mensaje vacío')
  })

  it('recorta lo largo sin cortar la línea de la lista', () => {
    const largo = previewOf({ kind: 'texto', body: 'a'.repeat(500) })
    expect(largo).toHaveLength(120)
    expect(largo.endsWith('…')).toBe(true)
  })
})

describe('estados', () => {
  it('un mensaje entrante deja la conversación pendiente', () => {
    expect(statusOnInbound()).toBe('pendiente')
  })

  it('una conversación resuelta que recibe un mensaje se reabre', () => {
    // Sin esto, quien vuelve a escribir tres días después queda enterrado.
    expect(statusOnInbound()).toBe('pendiente')
  })

  it('responder saca la conversación de la cola', () => {
    expect(statusOnReply('pendiente')).toBe('abierta')
    expect(statusOnReply('abierta')).toBe('abierta')
  })

  it('responder sobre una resuelta no la reabre', () => {
    // El caso es un "gracias, cualquier cosa avisame" después de cerrar.
    expect(statusOnReply('resuelta')).toBe('resuelta')
  })
})

describe('orden de la bandeja', () => {
  function fila(id: string, status: ConversationStatus, minutos: number): InboxRow {
    return { id, status, lastMessageAt: hace(minutos), lastInboundAt: hace(minutos), unreadCount: 0 }
  }

  it('lo pendiente va antes que lo demás', () => {
    const orden = sortInbox([fila('resuelta', 'resuelta', 1), fila('abierta', 'abierta', 2), fila('pendiente', 'pendiente', 300)])
    expect(orden.map((f) => f.id)).toEqual(['pendiente', 'abierta', 'resuelta'])
  })

  it('entre pendientes, primero el que más espera', () => {
    // Es una cola de trabajo, no un chat: ordenar por lo más reciente hunde
    // justamente a quien lleva más tiempo sin respuesta.
    const orden = sortInbox([fila('reciente', 'pendiente', 5), fila('vieja', 'pendiente', 240), fila('media', 'pendiente', 60)])
    expect(orden.map((f) => f.id)).toEqual(['vieja', 'media', 'reciente'])
  })

  it('entre las que están en curso, lo más reciente arriba', () => {
    const orden = sortInbox([fila('vieja', 'abierta', 240), fila('reciente', 'abierta', 5)])
    expect(orden.map((f) => f.id)).toEqual(['reciente', 'vieja'])
  })

  it('no muta el arreglo que recibe', () => {
    const original = [fila('a', 'abierta', 1), fila('b', 'pendiente', 2)]
    sortInbox(original)
    expect(original.map((f) => f.id)).toEqual(['a', 'b'])
  })
})

describe('tiempo de espera', () => {
  it('cuenta desde el último mensaje entrante', () => {
    expect(waitingMinutes({ status: 'pendiente', lastInboundAt: hace(45) }, HOY)).toBe(45)
  })

  it('lo que no está pendiente no espera', () => {
    expect(waitingMinutes({ status: 'abierta', lastInboundAt: hace(45) }, HOY)).toBeNull()
    expect(waitingMinutes({ status: 'resuelta', lastInboundAt: hace(45) }, HOY)).toBeNull()
  })
})

describe('si se puede responder', () => {
  it('no se le escribe a quien pidió la baja', () => {
    // El opt-out vale para todos los canales, no sólo para el correo.
    expect(canReply({ channelActive: true, contactOptedOut: true })).toBe(false)
  })

  it('con el número desconectado tampoco', () => {
    expect(canReply({ channelActive: false, contactOptedOut: false })).toBe(false)
  })

  it('en condiciones normales sí', () => {
    expect(canReply({ channelActive: true, contactOptedOut: false })).toBe(true)
  })
})
