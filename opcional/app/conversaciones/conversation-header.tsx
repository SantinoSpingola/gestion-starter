'use client'

import { Check, RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/core/ui/badge'
import { Button } from '@/core/ui/button'
import { STATUS_LABELS, type ConversationListItem } from '@/modules/inbox/client'
import { assignAction, setStatusAction } from './actions'

/**
 * Cabecera del hilo: quién es, quién lo atiende y los dos botones que importan.
 *
 * Nada de menús con seis opciones. En una bandeja compartida lo único que se
 * hace seguido es tomarla y darla por resuelta.
 */
export function ConversationHeader({
  conversation,
  members,
  canAssign,
  canResolve,
}: {
  conversation: ConversationListItem
  members: { id: string; name: string }[]
  canAssign: boolean
  canResolve: boolean
}) {
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function run(action: () => Promise<{ ok: true } | { ok: false; message: string }>) {
    startTransition(async () => {
      const result = await action()
      if (result.ok) router.refresh()
      else toast.error(result.message)
    })
  }

  const resuelta = conversation.status === 'resuelta'

  return (
    <header className="flex items-center justify-between gap-4 border-b border-border px-4 py-2.5">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {conversation.contactId ? (
            <Link href={`/contactos/${conversation.contactId}`} className="truncate text-sm font-semibold text-fg hover:text-accent-600">
              {conversation.contactName}
            </Link>
          ) : (
            <span className="truncate text-sm font-semibold text-fg">{conversation.contactName}</span>
          )}
          <Badge tone={resuelta ? 'success' : conversation.status === 'pendiente' ? 'warning' : 'neutral'}>
            {STATUS_LABELS[conversation.status]}
          </Badge>
        </div>
        <p className="truncate text-xs text-fg-muted">
          {conversation.contactPhone ?? conversation.externalId.split('@')[0]}
          {conversation.assigneeName ? ` · atiende ${conversation.assigneeName}` : ' · sin asignar'}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {canAssign ? (
          <select
            value={conversation.assigneeId ?? ''}
            disabled={pending}
            onChange={(e) => run(() => assignAction(conversation.id, e.target.value || null))}
            aria-label="Asignar conversación"
            className="rounded-[var(--radius-sm)] border border-border bg-surface px-2 py-1 text-xs text-fg outline-none focus:border-accent-500"
          >
            <option value="">Sin asignar</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        ) : null}

        {canResolve ? (
          <Button
            type="button"
            variant={resuelta ? 'ghost' : 'secondary'}
            loading={pending}
            onClick={() => run(() => setStatusAction(conversation.id, resuelta ? 'abierta' : 'resuelta'))}
          >
            {resuelta ? <RotateCcw size={14} strokeWidth={1.75} /> : <Check size={14} strokeWidth={1.75} />}
            {resuelta ? 'Reabrir' : 'Resolver'}
          </Button>
        ) : null}
      </div>
    </header>
  )
}
