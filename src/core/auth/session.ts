import 'server-only'
import { SignJWT, jwtVerify } from 'jose'
import { cookies } from 'next/headers'
import { APP, SESSION_COOKIE } from '@/core/config/app'
import { env } from '@/core/config/env'
import { loggerFor } from '@/core/logger'

/**
 * Sesión firmada en cookie httpOnly.
 *
 * La cookie guarda a quién pertenece la sesión y en qué tenant está parado, pero
 * NO sus permisos: esos se resuelven contra la base en cada request. Si a un
 * comercial le sacan un permiso, deja de tenerlo al instante y no cuando vence
 * su cookie.
 */

const log = loggerFor('auth.session')

export { SESSION_COOKIE }


export type SessionClaims = {
  userId: string
  tenantId: string
}

const secretKey = (): Uint8Array => new TextEncoder().encode(env().AUTH_SECRET)

export async function createSessionToken(claims: SessionClaims): Promise<string> {
  const days = env().AUTH_SESSION_DAYS
  return new SignJWT({ tenantId: claims.tenantId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setIssuer(APP.slug)
    .setAudience(`${APP.slug}-app`)
    .setExpirationTime(`${days}d`)
    .sign(secretKey())
}

export async function readSessionToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), { issuer: APP.slug, audience: `${APP.slug}-app` })
    const tenantId = payload.tenantId
    if (typeof payload.sub !== 'string' || typeof tenantId !== 'string') return null
    return { userId: payload.sub, tenantId }
  } catch (error) {
    log.debug('Sesión inválida o vencida', { error })
    return null
  }
}

export async function setSessionCookie(claims: SessionClaims): Promise<void> {
  const token = await createSessionToken(claims)
  const store = await cookies()

  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env().NODE_ENV === 'production',
    path: '/',
    maxAge: env().AUTH_SESSION_DAYS * 24 * 60 * 60,
  })
}

export async function clearSessionCookie(): Promise<void> {
  const store = await cookies()
  store.delete(SESSION_COOKIE)
}

export async function readSessionCookie(): Promise<SessionClaims | null> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  return token ? readSessionToken(token) : null
}
