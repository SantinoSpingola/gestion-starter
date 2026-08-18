'use client'

import { Send } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/core/ui/button'
import { sendMessageAction } from './actions'

/**
 * La caja de escribir.
 *
 * Enter manda, Shift+Enter hace un salto de línea: es lo que la mano ya sabe
 * hacer de cualquier otro chat, y pelearse con esa costumbre sólo genera
 * mensajes cortados a la mitad.
 *
 * El texto **no se borra hasta que el envío se confirma**. Si el proveedor falla
 * o se corta internet, lo escrito sigue ahí para reintentar.
 */
export function Composer({ conversationId, disabled, disabledReason }: { conversationId: string; disabled: boolean; disabledReason: string | null }) {
  const [body, setBody] = useState('')
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function enviar() {
    const texto = body.trim()
    if (texto.length === 0 || pending) return

    startTransition(async () => {
      const result = await sendMessageAction(conversationId, texto)

      if (result.ok) {
        setBody('')
        router.refresh()
      } else {
        toast.error(result.message)
      }
    })
  }

  if (disabled) {
    return (
      <div className="border-t border-border px-4 py-3">
        <p className="text-center text-sm text-fg-muted">{disabledReason ?? 'No se puede responder en esta conversación.'}</p>
      </div>
    )
  }

  return (
    <div className="flex items-end gap-2 border-t border-border px-4 py-3">
      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            enviar()
          }
        }}
        rows={1}
        placeholder="Escribí un mensaje…"
        className="max-h-40 min-h-[38px] flex-1 resize-none rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-fg outline-none placeholder:text-fg-subtle focus:border-accent-500"
      />
      <Button type="button" variant="primary" onClick={enviar} disabled={body.trim().length === 0} loading={pending}>
        <Send size={15} strokeWidth={1.75} />
        Enviar
      </Button>
    </div>
  )
}
