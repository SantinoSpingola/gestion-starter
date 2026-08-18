import { redirect } from 'next/navigation'
import { getSession, signOut } from '@/core/auth'
import { countPending } from '@/core/events'
import { visibleFor } from '@/core/navigation'
import { can } from '@/core/rbac'
import { Sidebar } from '@/core/ui/sidebar'
import { COMMANDS, NAV_GROUPS } from '../navigation'
import { Breadcrumbs } from './breadcrumbs'

/**
 * Shell de la aplicación.
 *
 * Es la única barrera de sesión: todo lo que cuelga de `(app)` está protegido.
 * El menú se filtra por permisos acá, pero eso es sólo cortesía visual — cada
 * server action vuelve a verificar del lado del servidor.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession()
  if (!session) redirect('/login')

  const allowed = (permission: Parameters<typeof can>[1]) => can(session.actor, permission)
  const groups = visibleFor(NAV_GROUPS, allowed)
  const commands = COMMANDS.filter((command) => !command.permission || allowed(command.permission))

  // El contador de la cola de fallidos vive en el sidebar: si el bus se está
  // atragantando, tiene que verse sin entrar a buscarlo.
  const counts = can(session.actor, 'eventos:ver') ? await countPending(session.actor.tenantId) : { failed: 0 }

  async function handleSignOut() {
    'use server'
    await signOut()
    redirect('/login')
  }

  return (
    <div className="flex h-dvh overflow-hidden">
      <Sidebar groups={groups} counts={{ 'failed-events': counts.failed }} tenantName={session.tenant.name} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Breadcrumbs
          groups={groups}
          commands={commands}
          user={{ name: session.user.name, email: session.user.email, roleName: session.role.name }}
          onSignOut={handleSignOut}
        />

        <main className="min-h-0 flex-1 overflow-y-auto">{children}</main>
      </div>
    </div>
  )
}
