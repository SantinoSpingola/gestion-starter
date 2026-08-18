import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { ShieldOff } from 'lucide-react'
import { getSession } from '@/core/auth'
import { visibleFor } from '@/core/navigation'
import { can } from '@/core/rbac'
import { EmptyState, PageHeader } from '@/core/ui/page-header'
import { NAV_GROUPS } from '../../navigation'

export const metadata: Metadata = { title: 'Sin acceso' }

/**
 * Adónde cae quien no tiene permiso para la pantalla que pidió.
 *
 * Existe para cortar el rebote: si el destino de "no podés ver esto" fuera otra
 * pantalla con permiso propio, un usuario sin ningún permiso quedaría rebotando
 * entre redirects hasta que el navegador corta. Acá el camino termina.
 */
export default async function SinAccesoPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  // Si SÍ tiene alguna sección, no llegó acá por falta de rol: llegó por una
  // pantalla puntual. Se lo devuelve a lo que sí puede usar.
  const groups = visibleFor(NAV_GROUPS, (permission) => can(session.actor, permission))
  const primera = groups.flatMap((group) => group.items)[0]

  return (
    <div>
      <PageHeader title="Sin acceso" />
      <EmptyState
        icon={ShieldOff}
        title="Tu usuario no tiene acceso a esta sección"
        description={
          primera
            ? `Tu rol es ${session.role.name}. Podés seguir trabajando desde ${primera.label}.`
            : `Tu rol es ${session.role.name} y todavía no tiene ninguna sección asignada. Pedile a quien administra el espacio que te asigne un rol con permisos.`
        }
      />
    </div>
  )
}
