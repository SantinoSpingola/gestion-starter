import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  CircleDollarSign,
  FileText,
  Inbox,
  Mail,
  MessagesSquare,
  Package,
  Settings,
  UserPlus,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

/**
 * Iconografía del sistema: una sola familia, `lucide-react`, siempre a 16px con
 * `strokeWidth={1.5}`.
 *
 * Las declaraciones de navegación nombran el icono con una cadena en vez de
 * referenciar el componente. Dos razones:
 *
 *  1. Un componente de React no cruza la frontera servidor → cliente. La
 *     declaración de menú se arma en el servidor y la consume el sidebar, que es
 *     cliente; con la referencia directa no se puede serializar.
 *  2. El set queda cerrado a propósito. Elegir de esta lista es lo que evita que
 *     dentro de seis meses convivan tres estilos de icono distintos.
 *
 * Sumá los que necesites y sacá los que no uses.
 */
export const ICONS = {
  activity: Activity,
  analytics: BarChart3,
  calendar: CalendarDays,
  chat: MessagesSquare,
  clients: Users,
  clientAdd: UserPlus,
  document: FileText,
  inbox: Inbox,
  mail: Mail,
  materials: Package,
  money: CircleDollarSign,
  settings: Settings,
  team: Building2,
  work: Wrench,
} as const satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

export function iconFor(name: IconName): LucideIcon {
  return ICONS[name]
}
