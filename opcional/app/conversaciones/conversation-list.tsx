'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useEffect } from 'react'
import { STATUS_LABELS, WAITING_ALERT_MINUTES, waitingMinutes, type ConversationListItem, type ConversationStatus } from '@/modules/inbox/client'
import { cn } from '@/core/ui/cn'

/**
 * Lista de conversaciones.
 *
 * **Se refresca sola cada pocos segundos.** Es una bandeja compartida: si dos
 * personas la miran y una responde, la otra tiene que verlo sin recargar, o van
 * a contestar las dos lo mismo. Se hace con `router.refresh()`, que revalida los
 * componentes de servidor sin perder el estado de lo que se está escribiendo.
 */

const REFRESH_MS = 8000

const FILTROS: readonly { key: ConversationStatus | 'todas'; label: string }[] = [
  { key: 'pendiente', label: 'Pendientes' },
  { key: 'abierta', label: 'En curso' },
  { key: 'todas', label: 'Todas' },
]

export function ConversationList({ conversations }: { conversations: ConversationListItem[] }) {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const filtro = params.get('estado') ?? 'pendiente'

  // La conversación abierta sale de la ruta: el layout no ve los params de sus
  // segmentos hijos, y el pathname sí está disponible acá.
  const activeId = pathname.split('/')[2] ?? null
  const visibles = filtro === 'todas' ? conversations : conversations.filter((c) => c.status === filtro)

  useEffect(() => {
    const id = setInterval(() => router.refresh(), REFRESH_MS)
    return () => clearInterval(id)
  }, [router])

  return (
    <div className="flex h-full min-h-0 w-[320px] shrink-0 flex-col border-r border-border">
      <div className="flex items-center gap-1 border-b border-border px-3 py-2">
        {FILTROS.map((f) => (
          <Link
            key={f.key}
            href={f.key === 'pendiente' ? pathname : `${pathname}?estado=${f.key}`}
            className={cn(
              'rounded-[var(--radius-sm)] px-2 py-1 text-xs font-medium transition-colors',
              filtro === f.key ? 'bg-surface-sunken text-fg' : 'text-fg-muted hover:text-fg',
            )}
          >
            {f.label}
          </Link>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {visibles.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-fg-muted">
            {filtro === 'pendiente' ? 'No hay nada esperando respuesta.' : 'No hay conversaciones acá.'}
          </p>
        ) : (
          visibles.map((c) => <Row key={c.id} conversation={c} active={c.id === activeId} />)
        )}
      </div>
    </div>
  )
}

function Row({ conversation, active }: { conversation: ConversationListItem; active: boolean }) {
  const espera = waitingMinutes(conversation)
  const urgente = espera !== null && espera >= WAITING_ALERT_MINUTES

  return (
    <Link
      href={`/conversaciones/${conversation.id}`}
      className={cn(
        'flex flex-col gap-0.5 border-b border-border px-3 py-2.5 transition-colors',
        active ? 'bg-accent-50 dark:bg-accent-950' : 'hover:bg-surface-hover',
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium text-fg">{conversation.contactName}</span>
        <span className={cn('shrink-0 text-xs tabular-nums', urgente ? 'text-[var(--danger-fg)]' : 'text-fg-subtle')}>
          {espera === null ? relativo(conversation.lastMessageAt) : esperando(espera)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs text-fg-muted">{conversation.lastMessagePreview ?? 'Sin mensajes'}</span>
        {conversation.unreadCount > 0 ? (
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-accent-600 text-[10px] font-semibold text-white">
            {conversation.unreadCount > 9 ? '9+' : conversation.unreadCount}
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 text-[10px] text-fg-subtle">
        <span>{STATUS_LABELS[conversation.status]}</span>
        {conversation.assigneeName ? <span>· {conversation.assigneeName}</span> : <span>· sin asignar</span>}
      </div>
    </Link>
  )
}

/** "hace 4 min" en la lista es ruido; el número solo alcanza y ocupa menos. */
function esperando(minutos: number): string {
  if (minutos < 60) return `${minutos} min`
  if (minutos < 1440) return `${Math.floor(minutos / 60)} h`
  return `${Math.floor(minutos / 1440)} d`
}

function relativo(fecha: Date | null): string {
  if (!fecha) return ''
  const minutos = Math.floor((Date.now() - new Date(fecha).getTime()) / 60_000)
  return esperando(Math.max(0, minutos))
}
