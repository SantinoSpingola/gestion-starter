'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { authenticate } from '@/core/auth'

/**
 * Acción de acceso.
 *
 * El mensaje de error es el mismo para "no existe el correo" y para "la
 * contraseña no es esa", a propósito: distinguirlos permite averiguar quién
 * tiene cuenta.
 */

const schema = z.object({
  email: z.string().trim().toLowerCase().email('Ingresá un correo válido'),
  password: z.string().min(1, 'Ingresá tu contraseña'),
})

export type LoginState = {
  error?: string
  fields?: Partial<Record<'email' | 'password', string>>
  email?: string
}

/** `FormData.get` puede devolver un `File`; sólo nos sirve el texto. */
function text(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = text(formData, 'email')
  const parsed = schema.safeParse({ email, password: text(formData, 'password') })

  if (!parsed.success) {
    const fields: LoginState['fields'] = {}
    for (const issue of parsed.error.issues) {
      const key = issue.path[0]
      if (key === 'email' || key === 'password') fields[key] ??= issue.message
    }
    return { fields, email }
  }

  const result = await authenticate(parsed.data)
  if (!result.ok) {
    return { error: 'El correo o la contraseña no son correctos', email }
  }

  // La raíz decide cuál es la primera pantalla útil para este usuario.
  redirect('/')
}
