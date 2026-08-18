'use client'

import { type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes, useId } from 'react'
import { cn } from './cn'

/**
 * Campos de formulario.
 *
 * El error REEMPLAZA al texto de ayuda, no se apila debajo: apilarlos mueve el
 * layout y obliga a leer dos líneas para entender una sola cosa.
 */

const controlBase = [
  'w-full rounded-[var(--radius-md)] border border-border bg-surface px-2.5 text-sm text-fg',
  'placeholder:text-fg-subtle',
  'transition-colors duration-[var(--duration)] ease-[var(--ease)]',
  'hover:border-border-strong',
  'disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-fg-subtle',
  'aria-[invalid=true]:border-[var(--danger-border)]',
]

type FieldShellProps = {
  label: string
  hint?: string
  error?: string
  required?: boolean
  htmlFor: string
  children: ReactNode
  className?: string
}

function FieldShell({ label, hint, error, required, htmlFor, children, className }: FieldShellProps) {
  return (
    <div className={cn('grid gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-xs font-medium text-fg">
        {label}
        {required ? <span className="ml-0.5 text-[var(--danger-fg)]">*</span> : null}
      </label>

      {children}

      {error ? (
        <p id={`${htmlFor}-error`} className="text-xs text-[var(--danger-fg)]">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-fg-subtle">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> & {
  label: string
  hint?: string
  error?: string
  /** Alinea a la derecha y activa cifras tabulares. Para dinero y cantidades. */
  numeric?: boolean
  prefix?: string
}

export function TextField({ label, hint, error, numeric, prefix, className, id, ...props }: TextFieldProps) {
  const generated = useId()
  const fieldId = id ?? generated

  return (
    <FieldShell label={label} hint={hint} error={error} required={props.required} htmlFor={fieldId} className={className}>
      <div className="relative flex items-center">
        {prefix ? (
          <span className="pointer-events-none absolute left-2.5 text-sm text-fg-subtle" aria-hidden="true">
            {prefix}
          </span>
        ) : null}
        <input
          id={fieldId}
          className={cn(
            controlBase,
            'h-[var(--control-md)]',
            prefix && 'pl-6',
            numeric && 'text-right [font-variant-numeric:tabular-nums]',
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
          {...props}
        />
      </div>
    </FieldShell>
  )
}

type TextAreaFieldProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string
  hint?: string
  error?: string
}

export function TextAreaField({ label, hint, error, className, id, rows = 3, ...props }: TextAreaFieldProps) {
  const generated = useId()
  const fieldId = id ?? generated

  return (
    <FieldShell label={label} hint={hint} error={error} required={props.required} htmlFor={fieldId} className={className}>
      <textarea
        id={fieldId}
        rows={rows}
        className={cn(controlBase, 'resize-y py-1.5 leading-5')}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined}
        {...props}
      />
    </FieldShell>
  )
}
