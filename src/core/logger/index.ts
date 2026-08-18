/**
 * Logger estructurado (sección 6.2: cero `console.log` en el código final).
 *
 * Emite una línea JSON por evento, con contexto acumulable. En desarrollo la
 * imprime legible; en producción, JSON crudo para que lo parsee el agregador.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const SEVERITY: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

export type LogContext = Record<string, unknown>

export type Logger = {
  debug(message: string, context?: LogContext): void
  info(message: string, context?: LogContext): void
  warn(message: string, context?: LogContext): void
  error(message: string, context?: LogContext): void
  /** Deriva un logger que arrastra contexto fijo (tenant, request, handler). */
  child(context: LogContext): Logger
}

/**
 * Nunca dejar que un dato sensible caiga en el log (sección 6.4). La lista
 * cubre los nombres que efectivamente usamos: tokens de Meta, sesión, hashes.
 */
const REDACTED_KEYS = /^(password|password_hash|token|access_token|refresh_token|secret|authorization|cookie|api_key)$/i

function redact(context: LogContext): LogContext {
  const safe: LogContext = {}
  for (const [key, value] of Object.entries(context)) {
    safe[key] = REDACTED_KEYS.test(key) ? '[redactado]' : value
  }
  return safe
}

function serializeError(value: unknown): unknown {
  if (!(value instanceof Error)) return value
  return { name: value.name, message: value.message, stack: value.stack }
}

function currentLevel(): LogLevel {
  const raw = process.env.LOG_LEVEL
  return raw === 'debug' || raw === 'info' || raw === 'warn' || raw === 'error' ? raw : 'info'
}

/* eslint-disable no-console -- este archivo ES la salida de log; el resto del código usa `logger`. */
function emit(level: LogLevel, message: string, base: LogContext, extra?: LogContext): void {
  if (SEVERITY[level] < SEVERITY[currentLevel()]) return

  const context = redact({ ...base, ...extra })
  if (context.error) context.error = serializeError(context.error)

  const record = { ts: new Date().toISOString(), level, msg: message, ...context }

  if (process.env.NODE_ENV === 'production') {
    console[level === 'debug' ? 'log' : level](JSON.stringify(record))
    return
  }

  const detail = Object.keys(context).length > 0 ? ` ${JSON.stringify(context)}` : ''
  console[level === 'debug' ? 'log' : level](`${level.toUpperCase().padEnd(5)} ${message}${detail}`)
}
/* eslint-enable no-console */

function build(base: LogContext): Logger {
  return {
    debug: (message, context) => emit('debug', message, base, context),
    info: (message, context) => emit('info', message, base, context),
    warn: (message, context) => emit('warn', message, base, context),
    error: (message, context) => emit('error', message, base, context),
    child: (context) => build({ ...base, ...context }),
  }
}

export const logger: Logger = build({})

export const loggerFor = (component: string, context: LogContext = {}): Logger =>
  logger.child({ component, ...context })
