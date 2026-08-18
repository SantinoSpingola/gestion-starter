import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSession } from '@/core/auth'
import { Logo, Wordmark } from '@/core/ui/logo'
import { LoginForm } from './login-form'

export const metadata: Metadata = { title: 'Acceder' }

export default async function LoginPage() {
  const session = await getSession()
  if (session) redirect('/')

  return (
    <main className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-bg px-4 py-10">
      {/*
        Marca de agua: el único lugar donde el águila aparece a gran tamaño.
        Muy tenue y fuera del área de lectura, para que ambiente sin competir
        con el formulario — es la pantalla de acceso, no una landing.
      */}
      <Logo
        size={480}
        className="pointer-events-none absolute -right-32 -bottom-32 text-accent-600 opacity-[0.05] dark:opacity-[0.06]"
      />

      <div className="relative w-full max-w-[336px]">
        <Wordmark className="mb-7" />

        <h1 className="text-xl font-semibold text-fg">Acceder</h1>
        <p className="mt-1 mb-6 text-sm text-fg-muted">Entrá con la cuenta de tu equipo.</p>

        <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-5">
          <LoginForm />
        </div>
      </div>
    </main>
  )
}
