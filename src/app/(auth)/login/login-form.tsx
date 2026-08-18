'use client'

import { AlertCircle } from 'lucide-react'
import { useActionState } from 'react'
import { useFormStatus } from 'react-dom'
import { Button } from '@/core/ui/button'
import { TextField } from '@/core/ui/field'
import { login, type LoginState } from './actions'

export function LoginForm() {
  const [state, formAction] = useActionState<LoginState, FormData>(login, {})

  return (
    <form action={formAction} className="grid gap-4" noValidate>
      {state.error ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-2 text-xs text-[var(--danger-fg)]"
        >
          <AlertCircle size={14} strokeWidth={1.5} className="mt-px shrink-0" />
          {state.error}
        </p>
      ) : null}

      <TextField
        label="Correo"
        name="email"
        type="email"
        autoComplete="username"
        defaultValue={state.email}
        error={state.fields?.email}
        required
        autoFocus
      />

      <TextField
        label="Contraseña"
        name="password"
        type="password"
        autoComplete="current-password"
        error={state.fields?.password}
        required
      />

      <Submit />
    </form>
  )
}

function Submit() {
  const { pending } = useFormStatus()

  return (
    <Button type="submit" variant="primary" size="lg" loading={pending} className="mt-1 w-full">
      {pending ? 'Entrando…' : 'Entrar'}
    </Button>
  )
}
