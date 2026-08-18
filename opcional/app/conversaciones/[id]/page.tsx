import { notFound } from 'next/navigation'
import { requirePage } from '@/core/auth/page-guard'
import { can } from '@/core/rbac'
import { inboxModule } from '@/modules/inbox'
import { pipelineModule } from '@/modules/pipeline'
import { Composer } from '../composer'
import { ConversationHeader } from '../conversation-header'
import { Thread } from '../thread'

/**
 * Una conversación abierta.
 *
 * Se marca como leída al entrar, del lado del servidor: hacerlo desde el cliente
 * dejaría el contador desincronizado apenas alguien abra el hilo con el
 * JavaScript todavía cargando.
 */
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePage('inbox:ver')
  const { id } = await params

  const result = await inboxModule.get(session.actor, id)
  if (!result.ok) notFound()

  const { conversation, messages, optedOut, channel } = result.value

  await inboxModule.markRead(session.actor, id)

  // Quién puede atender sale del equipo que ya conoce `pipeline`: duplicar esa
  // lista acá haría que un alta nueva apareciera en un lado y no en el otro.
  const equipo = await pipelineModule.listAssignees(session.actor)
  const miembros = equipo.ok ? equipo.value : []
  const puedeResponder = can(session.actor, 'inbox:responder')
  const desconectado = channel !== null && !channel.active

  return (
    <>
      <ConversationHeader
        conversation={conversation}
        members={miembros}
        canAssign={can(session.actor, 'inbox:asignar')}
        canResolve={puedeResponder}
      />

      <Thread messages={messages} />

      <Composer
        conversationId={conversation.id}
        disabled={!puedeResponder || optedOut || desconectado}
        disabledReason={
          !puedeResponder
            ? 'No tenés permiso para responder mensajes.'
            : optedOut
              ? 'Esta persona pidió no recibir más mensajes.'
              : desconectado
                ? 'El número de WhatsApp está desconectado.'
                : null
        }
      />
    </>
  )
}
