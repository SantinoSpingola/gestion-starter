/**
 * Entorno de los tests.
 *
 * Se fija ANTES de que cualquier módulo lea `process.env`, así que la validación
 * de `core/config/env` ve una configuración completa y coherente. La base es
 * PGlite en memoria: cada archivo de test corre en su propio worker y por lo
 * tanto en su propia base, descartable y sin estado compartido.
 */
// Vitest ya fija `NODE_ENV=test`; el cast existe porque el tipo lo marca como
// sólo lectura y acá, en el arranque del proceso de test, sí corresponde tocarlo.
const mutableEnv = process.env as Record<string, string | undefined>
mutableEnv.NODE_ENV ??= 'test'

process.env.DATABASE_DRIVER = 'pglite'
process.env.PGLITE_DIR = 'memory://'
process.env.AUTH_DRIVER = 'local'
process.env.AUTH_SECRET ??= 'secreto-de-tests-suficientemente-largo-1234'
process.env.TOKEN_ENCRYPTION_KEY ??= '0'.repeat(64)
process.env.CRON_SECRET ??= 'cron-tests'
process.env.LOG_LEVEL ??= 'error'
