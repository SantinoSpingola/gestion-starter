'use client'

import { AlertCircle, Check, CheckCheck, Clock } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { MessageRecord } from '@/modules/inbox/client'
import { cn } from '@/core/ui/cn'

/**
 * El hilo.
 *
 * Baja solo al último mensaje al abrir y cada vez que llega uno nuevo, salvo que
 * quien mira haya subido a leer algo: interrumpir esa lectura para saltar abajo
 * es la forma más rápida de que alguien pierda el hilo de lo que estaba
 * buscando.
 */

const CERCA_DEL_FONDO = 120

export function Thread({ messages }: { messages: MessageRecord[] }) {
  const contenedor = useRef<HTMLDivElement>(null)
  const ultimoId = messages.at(-1)?.id ?? null

  useEffect(() => {
    const nodo = contenedor.current
    if (!nodo) return

    const distancia = nodo.scrollHeight - nodo.scrollTop - nodo.clientHeight
    if (distancia < CERCA_DEL_FONDO || nodo.scrollTop === 0) {
      nodo.scrollTop = nodo.scrollHeight
    }
  }, [ultimoId])

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <p className="text-sm text-fg-muted">Todavía no hay mensajes en esta conversación.</p>
      </div>
    )
  }

  return (
    <div ref={contenedor} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <div className="flex flex-col gap-2">
        {messages.map((message, i) => (
          <Burbuja key={message.id} message={message} previo={messages[i - 1] ?? null} />
        ))}
      </div>
    </div>
  )
}

function Burbuja({ message, previo }: { message: MessageRecord; previo: MessageRecord | null }) {
  const mio = message.direction === 'saliente'
  const nuevoDia = previo === null || !mismoDia(previo.sentAt, message.sentAt)

  return (
    <>
      {nuevoDia ? (
        <p className="my-2 text-center text-[11px] font-medium text-fg-subtle">{fecha(message.sentAt)}</p>
      ) : null}

      <div className={cn('flex', mio ? 'justify-end' : 'justify-start')}>
        <Globo message={message} mio={mio} />
      </div>
    </>
  )
}

function Globo({ message, mio }: { message: MessageRecord; mio: boolean }) {
  return (
    <div
      className={cn(
        'max-w-[min(560px,78%)] rounded-[var(--radius-md)] px-3 py-2 text-sm',
        mio ? 'bg-accent-600 text-white' : 'border border-border bg-surface text-fg',
      )}
    >
      {message.kind !== 'texto' ? (
        <p className={cn('mb-0.5 text-xs font-medium', mio ? 'text-white/75' : 'text-fg-muted')}>
          {message.mediaName ?? etiqueta(message.kind)}
        </p>
      ) : null}

      {message.body ? <p className="break-words whitespace-pre-wrap">{message.body}</p> : null}

      <div className={cn('mt-0.5 flex items-center justify-end gap-1 text-[10px]', mio ? 'text-white/70' : 'text-fg-subtle')}>
        {message.authorName && mio ? <span>{message.authorName}</span> : null}
        <span className="tabular-nums">{hora(message.sentAt)}</span>
        {mio ? <Acuse status={message.status} /> : null}
      </div>
    </div>
  )
}

/** El acuse de entrega: el mismo lenguaje visual que WhatsApp, sin inventar otro. */
function Acuse({ status }: { status: MessageRecord['status'] }) {
  if (status === 'fallido') return <AlertCircle size={12} className="text-[var(--danger-fg)]" />
  if (status === 'pendiente') return <Clock size={12} />
  if (status === 'enviado') return <Check size={12} />
  return <CheckCheck size={12} className={status === 'leido' ? 'text-sky-300' : undefined} />
}

const ETIQUETAS: Record<string, string> = {
  imagen: 'Foto',
  audio: 'Audio',
  video: 'Video',
  documento: 'Documento',
  ubicacion: 'Ubicación',
  contacto: 'Contacto',
  sticker: 'Sticker',
  desconocido: 'Mensaje no soportado',
}

const etiqueta = (kind: string): string => ETIQUETAS[kind] ?? 'Adjunto'

const mismoDia = (a: Date | string, b: Date | string): boolean =>
  new Date(a).toDateString() === new Date(b).toDateString()

const hora = (value: Date | string): string =>
  new Date(value).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })

function fecha(value: Date | string): string {
  const d = new Date(value)
  const hoy = new Date()
  if (d.toDateString() === hoy.toDateString()) return 'Hoy'

  const ayer = new Date(hoy.getTime() - 86_400_000)
  if (d.toDateString() === ayer.toDateString()) return 'Ayer'

  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long' })
}
