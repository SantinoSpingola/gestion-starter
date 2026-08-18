import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { requirePage } from '@/core/auth/page-guard'
import { inboxModule } from '@/modules/inbox'
import { ConversationList } from './conversation-list'

export const metadata: Metadata = { title: 'Conversaciones' }

/**
 * Contact center.
 *
 * La lista vive en el layout y no en la página para que **no se recargue al
 * cambiar de conversación**: al pasar de un hilo a otro, Next re-renderiza sólo
 * el panel derecho. Con la lista adentro de la página, cada clic la haría
 * parpadear entera y se perdería la posición del scroll.
 *
 * Por eso también se traen las conversaciones **sin filtrar por estado**: un
 * layout no ve los `searchParams`, y filtrar en el cliente sobre las cien filas
 * que ya están cargadas es instantáneo. Pedirle al servidor una lista distinta
 * por cada solapa costaría un viaje y un parpadeo por clic.
 */
export default async function ConversationsLayout({ children }: { children: ReactNode }) {
  const session = await requirePage('inbox:ver')

  const result = await inboxModule.list(session.actor)
  const conversations = result.ok ? result.value.conversations : []

  return (
    <div className="flex h-full min-h-0">
      <ConversationList conversations={conversations} />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  )
}
