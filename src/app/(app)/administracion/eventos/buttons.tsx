'use client'

import { Play, RotateCw } from 'lucide-react'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/core/ui/button'
import { dispatchNowAction, retryHandlerAction } from './actions'

export function RetryButton({ eventId, handlerName }: { eventId: string; handlerName: string }) {
  const [pending, startTransition] = useTransition()

  return (
    <Button
      variant="secondary"
      size="sm"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          await retryHandlerAction(eventId, handlerName)
          toast.success('Reintento encolado')
        })
      }
    >
      <RotateCw size={14} strokeWidth={1.5} />
      Reintentar
    </Button>
  )
}

export function DispatchButton() {
  const [pending, startTransition] = useTransition()

  return (
    <Button
      variant="primary"
      loading={pending}
      onClick={() =>
        startTransition(async () => {
          await dispatchNowAction()
          toast.success('Despachador ejecutado')
        })
      }
    >
      <Play size={14} strokeWidth={1.5} />
      Procesar ahora
    </Button>
  )
}
