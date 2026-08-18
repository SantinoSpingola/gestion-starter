import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { cn } from './cn'

/**
 * Botón.
 *
 * Las alturas salen de los tokens de control, así que un botón y un input puestos
 * al lado miden exactamente lo mismo. La variante primaria es la única que usa el
 * acento: si hay dos acentos en pantalla, ninguno es la acción principal.
 */
const button = cva(
  [
    'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius-md)]',
    'font-medium transition-colors duration-[var(--duration)] ease-[var(--ease)]',
    'disabled:pointer-events-none disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:shrink-0',
  ],
  {
    variants: {
      variant: {
        primary: 'bg-accent-600 text-fg-on-accent hover:bg-accent-700',
        secondary: 'border border-border bg-surface text-fg hover:bg-surface-hover',
        ghost: 'text-fg-muted hover:bg-surface-hover hover:text-fg',
        danger: 'bg-danger-fg text-white hover:opacity-90',
        link: 'text-accent-600 underline-offset-2 hover:underline',
      },
      size: {
        sm: 'h-[var(--control-sm)] px-2.5 text-xs',
        md: 'h-[var(--control-md)] px-3 text-sm',
        lg: 'h-[var(--control-lg)] px-4 text-sm',
        icon: 'h-[var(--control-md)] w-[var(--control-md)]',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> &
  VariantProps<typeof button> & {
    asChild?: boolean
    /** Muestra el spinner y bloquea el botón. El texto lo cambia quien lo usa. */
    loading?: boolean
  }

export function Button({ className, variant, size, asChild, loading, children, disabled, ...props }: ButtonProps) {
  // Con `asChild`, Slot exige un único hijo: se pasa el que vino tal cual, sin
  // envolverlo ni inyectarle el spinner (un link no tiene estado de carga).
  if (asChild) {
    return (
      <Slot className={cn(button({ variant, size }), className)} {...props}>
        {children}
      </Slot>
    )
  }

  return (
    <button
      className={cn(button({ variant, size }), className)}
      disabled={disabled ?? loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 size={14} strokeWidth={1.5} className="animate-spin" /> : null}
      {children}
    </button>
  )
}

export { button as buttonVariants }
