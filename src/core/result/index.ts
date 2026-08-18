/**
 * Resultado tipado (sección 6.2).
 *
 * Los casos de uso devuelven `Result`, no lanzan. Una excepción en un caso de
 * uso significa "esto no debería haber pasado nunca"; un `err()` significa
 * "esto pasa, es parte del negocio, y el que llama tiene que decidir qué hacer".
 *
 * El discriminante es `ok`, así que TypeScript estrecha el tipo solo:
 *
 *   const r = await crearContacto(input)
 *   if (!r.ok) return r.error.code   // ← acá `r.error` existe
 *   return r.value.id                // ← acá `r.value` existe
 */

export type Ok<T> = { readonly ok: true; readonly value: T }
export type Err<E> = { readonly ok: false; readonly error: E }
export type Result<T, E = AppError> = Ok<T> | Err<E>

export const ok = <T>(value: T): Ok<T> => ({ ok: true, value })
export const err = <E>(error: E): Err<E> => ({ ok: false, error })

/**
 * Vocabulario de error compartido. Cada `kind` tiene una traducción única a
 * HTTP y a mensaje de UI, así que el borde no tiene que adivinar.
 */
export type ErrorKind =
  | 'validation' // el input no cumple el contrato
  | 'not_found' // el recurso no existe (o no existe para este tenant)
  | 'conflict' // choca con el estado actual (duplicado, versión vieja)
  | 'forbidden' // el actor no tiene el permiso
  | 'unauthorized' // no hay sesión
  | 'rule_violation' // el input es válido pero el dominio lo rechaza
  | 'unavailable' // un puerto externo falló
  | 'internal'

export type AppError = {
  readonly kind: ErrorKind
  /** Código estable, en snake_case. Es lo que se loguea y se testea. */
  readonly code: string
  /** Mensaje en español, apto para mostrarle a un usuario. */
  readonly message: string
  /** Errores por campo, para pintar el formulario. */
  readonly fields?: Readonly<Record<string, string>>
  readonly cause?: unknown
}

type ErrorInit = Omit<AppError, 'kind' | 'code' | 'message'>

const make =
  (kind: ErrorKind) =>
  (code: string, message: string, init: ErrorInit = {}): AppError => ({ kind, code, message, ...init })

export const validationError = make('validation')
export const notFoundError = make('not_found')
export const conflictError = make('conflict')
export const forbiddenError = make('forbidden')
export const unauthorizedError = make('unauthorized')
export const ruleViolation = make('rule_violation')
export const unavailableError = make('unavailable')
export const internalError = make('internal')

export const HTTP_STATUS_BY_KIND: Readonly<Record<ErrorKind, number>> = {
  validation: 422,
  not_found: 404,
  conflict: 409,
  forbidden: 403,
  unauthorized: 401,
  rule_violation: 422,
  unavailable: 503,
  internal: 500,
}

/** Encadena resultados sin anidar `if (!r.ok)` cinco veces. */
export function map<T, U, E>(result: Result<T, E>, fn: (value: T) => U): Result<U, E> {
  return result.ok ? ok(fn(result.value)) : result
}

export function flatMap<T, U, E>(result: Result<T, E>, fn: (value: T) => Result<U, E>): Result<U, E> {
  return result.ok ? fn(result.value) : result
}

/**
 * Convierte una promesa que puede lanzar en un `Result`. Se usa en el borde
 * con proveedores externos, donde lanzar sí es la convención ajena.
 */
export async function attempt<T>(fn: () => Promise<T>, onError: (cause: unknown) => AppError): Promise<Result<T>> {
  try {
    return ok(await fn())
  } catch (cause) {
    return err(onError(cause))
  }
}

/** Desempaqueta o lanza. Sólo para tests y para el arranque del proceso. */
export function unwrap<T, E>(result: Result<T, E>): T {
  if (result.ok) return result.value
  throw new Error(`unwrap() sobre un error: ${JSON.stringify(result.error)}`)
}
