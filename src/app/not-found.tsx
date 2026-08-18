import Link from 'next/link'
import type { Metadata } from 'next'
import { getSession } from '@/core/auth'
import { Button } from '@/core/ui/button'
import { Wordmark } from '@/core/ui/logo'

export const metadata: Metadata = { title: 'Página no encontrada' }

/**
 * 404 propia y sobria.
 *
 * Manda a una pantalla que existe según haya sesión o no: rebotar a alguien sin
 * sesión contra el listado de contactos sólo le produce una redirección más.
 */
export default async function NotFound() {
  const session = await getSession()

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4">
      <div className="w-full max-w-[380px]">
        <Wordmark className="mb-7" />

        <p className="font-mono text-xs text-fg-subtle">404</p>
        <h1 className="mt-1 text-xl font-semibold text-fg">Esta página no existe</h1>
        <p className="mt-1 text-sm text-fg-muted">
          Puede que el enlace esté mal escrito, o que apunte a algo que se movió de lugar.
        </p>

        <Button asChild variant="primary" className="mt-5">
          <Link href={session ? '/contactos' : '/login'}>{session ? 'Ir a Contactos' : 'Ir al acceso'}</Link>
        </Button>
      </div>
    </main>
  )
}
