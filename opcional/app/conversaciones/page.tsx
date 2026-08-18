import { MessagesSquare } from 'lucide-react'
import { requirePage } from '@/core/auth/page-guard'
import { EmptyState } from '@/core/ui/page-header'
import { inboxModule } from '@/modules/inbox'

/**
 * Panel derecho sin conversación elegida.
 *
 * Aprovecha el hueco para decir el estado del número conectado: si WhatsApp está
 * caído, éste es el primer lugar donde alguien lo va a mirar.
 */
export default async function ConversationsPage() {
  const session = await requirePage('inbox:ver')
  const result = await inboxModule.list(session.actor)

  const canales = result.ok ? result.value.channels : []
  const conectado = canales.some((c) => c.active)

  if (canales.length === 0) {
    return (
      <EmptyState
        icon={MessagesSquare}
        title="Todavía no hay ningún número conectado"
        description="Cuando se conecte el WhatsApp, las conversaciones van a aparecer acá solas, sin que haya que importar nada."
      />
    )
  }

  return (
    <EmptyState
      icon={MessagesSquare}
      title="Elegí una conversación"
      description={
        conectado
          ? `${canales.map((c) => c.displayName).join(', ')} · conectado. Los mensajes nuevos entran solos.`
          : 'El número de WhatsApp figura desconectado: no se pueden enviar ni recibir mensajes hasta que vuelva.'
      }
    />
  )
}
