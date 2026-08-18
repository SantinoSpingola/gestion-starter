/**
 * `server-only` marca módulos que nunca deben terminar en el bundle del
 * cliente. Bajo Vitest no hay bundle de cliente, y el paquete real lanza al
 * importarse fuera de Next, así que se reemplaza por este módulo vacío.
 */
export {}
