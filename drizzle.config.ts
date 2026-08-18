import { defineConfig } from 'drizzle-kit'

/**
 * Sólo se usa para GENERAR migraciones (`drizzle-kit generate`), que es una
 * operación offline sobre el schema y no necesita una base viva. Aplicarlas es
 * trabajo de `scripts/db-push.ts`, que sabe hablar con los dos drivers (ADR-002).
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
  strict: true,
  verbose: true,
})
