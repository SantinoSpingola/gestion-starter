/**
 * Schema del core. Genérico: no conoce ningún dominio de negocio.
 *
 * Las tablas de cada módulo viven en `src/modules/<m>/infrastructure/schema.ts`
 * y se componen en `src/schema.ts`, que es lo que consume drizzle-kit. El core
 * no las importa nunca (P1).
 */
export * from './tenancy'
export * from './platform'
