/**
 * Composición del schema para drizzle-kit.
 *
 * Es el único lugar del sistema que conoce las tablas de todos los módulos, y
 * existe sólo para que el generador de migraciones vea el esquema completo. El
 * código de la aplicación nunca importa desde acá: cada módulo usa sus propias
 * tablas y el core las suyas (P1, P2).
 *
 * Al agregar un módulo con tablas propias, se suma una línea acá y nada más:
 *
 *     export * from '@/modules/clientes/infrastructure/schema'
 */
export * from '@/core/db/schema'
