'use client'

import { useEffect } from 'react'
import { Button } from '@/core/ui/button'
import { Wordmark } from '@/core/ui/logo'

/**
 * Pantalla de error inesperado.
 *
 * Muestra el `digest` y nada más: el mensaje real de un error de servidor puede
 * contener nombres de tabla, rutas o fragmentos de consulta. El `digest` es lo
 * que permite encontrar la traza completa en el log del servidor.
 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // El logger estructurado es de servidor; acá sólo queda el reporte del
    // navegador, que Next ya envía al log del servidor con este mismo digest.
  }, [error])

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4">
      <div className="w-full max-w-[380px]">
        <Wordmark className="mb-7" />

        <p className="font-mono text-xs text-fg-subtle">Error</p>
        <h1 className="mt-1 text-xl font-semibold text-fg">Algo se rompió de nuestro lado</h1>
        <p className="mt-1 text-sm text-fg-muted">
          No es algo que hayas hecho mal. Podés reintentar; si vuelve a pasar, pasanos el código de abajo.
        </p>

        {error.digest ? (
          <p className="mt-3 rounded-[var(--radius-md)] border border-border bg-surface-sunken px-2 py-1.5 font-mono text-xs text-fg-muted">
            {error.digest}
          </p>
        ) : null}

        <Button variant="primary" onClick={reset} className="mt-5">
          Reintentar
        </Button>
      </div>
    </main>
  )
}
