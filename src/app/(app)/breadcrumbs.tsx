'use client'

import { usePathname } from 'next/navigation'
import { APP } from '@/core/config/app'
import type { Command, NavGroup } from '@/core/navigation'
import { Topbar, type Crumb } from '@/core/ui/topbar'

/**
 * Deriva las migas de la ruta actual y arma la topbar.
 *
 * La primera miga sale de la entrada de menú que corresponde, así que el nombre
 * de una sección se escribe UNA sola vez —en la declaración del módulo— y no se
 * puede desincronizar con el sidebar.
 */

/** Segmentos que no tienen entrada de menú propia. */
const SEGMENT_LABELS: Readonly<Record<string, string>> = {
  nuevo: 'Nuevo',
  editar: 'Editar',
  administracion: 'Administración',
  configuracion: 'Configuración',
  eventos: 'Eventos',
  usuarios: 'Usuarios',
}

type BreadcrumbsProps = {
  groups: readonly NavGroup[]
  commands: readonly Command[]
  user: { name: string; email: string; roleName: string }
  onSignOut: () => Promise<void>
}

export function Breadcrumbs({ groups, commands, user, onSignOut }: BreadcrumbsProps) {
  const pathname = usePathname()
  const crumbs = buildCrumbs(pathname, groups)

  return <Topbar crumbs={crumbs} commands={commands} user={user} onSignOut={onSignOut} />
}

function buildCrumbs(pathname: string, groups: readonly NavGroup[]): Crumb[] {
  const items = groups.flatMap((group) => group.items)

  // La entrada de menú más específica que sea prefijo de la ruta actual.
  const root = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]

  if (!root) return [{ label: SEGMENT_LABELS[pathname.split('/')[1] ?? ''] ?? APP.name }]

  const crumbs: Crumb[] = [{ label: root.label, href: root.href }]

  const rest = pathname.slice(root.href.length).split('/').filter(Boolean)
  for (const segment of rest) {
    // Un id crudo no se muestra: hasta que la página informe el nombre real, se
    // rotula como "Detalle" en vez de escupir un UUID en la barra.
    const label = SEGMENT_LABELS[segment] ?? (isOpaqueId(segment) ? 'Detalle' : capitalize(segment))
    crumbs.push({ label })
  }

  return crumbs
}

function isOpaqueId(segment: string): boolean {
  return /^[0-9a-f-]{16,}$/i.test(segment) || /^\d+$/.test(segment)
}

function capitalize(value: string): string {
  const clean = value.replace(/-/g, ' ')
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}
