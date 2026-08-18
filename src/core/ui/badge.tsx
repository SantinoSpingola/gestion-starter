import { cva, type VariantProps } from 'class-variance-authority'
import type { ReactNode } from 'react'
import { cn } from './cn'

/**
 * Badge de estado.
 *
 * Texto chico con borde de 1px y fondo de baja opacidad. No es una píldora
 * gigante de color saturado: en una tabla con 50 filas, eso se vuelve ruido y
 * tapa el dato, que es lo que la persona vino a leer.
 */
const badge = cva(
  'inline-flex items-center gap-1 rounded-[var(--radius-sm)] border px-1.5 py-px text-xs font-medium leading-4 whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'border-border bg-surface-sunken text-fg-muted',
        accent: 'border-accent-200 bg-accent-50 text-accent-700 dark:border-accent-800 dark:bg-accent-950 dark:text-accent-300',
        success: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-fg)]',
        warning: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-fg)]',
        danger: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-fg)]',
        info: 'border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info-fg)]',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

type BadgeProps = VariantProps<typeof badge> & {
  children: ReactNode
  className?: string
}

export function Badge({ tone, children, className }: BadgeProps) {
  return <span className={cn(badge({ tone }), className)}>{children}</span>
}

/** Punto de color a la izquierda de un badge, cuando el color es el dato. */
export function Dot({ className }: { className?: string }) {
  return <span className={cn('size-1.5 rounded-full bg-current opacity-70', className)} aria-hidden="true" />
}
