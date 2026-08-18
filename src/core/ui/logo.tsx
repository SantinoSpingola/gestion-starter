import { APP } from '@/core/config/app'
import { cn } from './cn'

/**
 * Marca del sistema.
 *
 * Un marcador neutro para que el kit arranque sin verse a medio hacer:
 * **reemplazalo por el logotipo real apenas exista**. Hereda el color del
 * texto, como el resto del iconario.
 */
export function Logo({ className, size = 16 }: { className?: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cn('shrink-0', className)}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="3.4" fill="currentColor" />
    </svg>
  )
}

/** Marca + nombre, para el sidebar expandido y la pantalla de acceso. */
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <Logo size={18} className="text-accent-600" />
      <span className="text-[15px] font-semibold tracking-[-0.02em]">{APP.name}</span>
    </span>
  )
}
