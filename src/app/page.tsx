import { redirect } from 'next/navigation'
import { getSession } from '@/core/auth'
import { visibleFor } from '@/core/navigation'
import { can } from '@/core/rbac'
import { NAV_GROUPS } from './navigation'

/**
 * La raíz no tiene pantalla propia: manda a la primera pantalla útil.
 *
 * "Primera útil" se decide por el menú y por los permisos de quien entra, no
 * por una constante: así, cuando agregás un módulo, el destino se acomoda solo,
 * y un usuario que no tiene acceso a la sección de arriba no aterriza en un
 * redirect que rebota.
 */
export default async function RootPage() {
  const session = await getSession()
  if (!session) redirect('/login')

  const groups = visibleFor(NAV_GROUPS, (permission) => can(session.actor, permission))
  const primera = groups.flatMap((group) => group.items)[0]

  redirect(primera?.href ?? '/sin-acceso')
}
