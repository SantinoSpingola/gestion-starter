/**
 * Identidad de la aplicación.
 *
 * **Esto es lo primero que se edita al arrancar un sistema nuevo.** Todo lo que
 * lleva el nombre del producto —la cookie de sesión, el rol de base de datos,
 * el correo del usuario de sistema, la clave de preferencias del navegador—
 * sale de acá y de ningún otro lado.
 *
 * En el sistema del que salió este kit, ese nombre estaba repetido en siete
 * archivos. Cambiar de marca implicaba buscarlo por todo el código y era
 * cuestión de tiempo que alguno quedara viejo.
 */

export const APP = {
  /** Nombre visible. Aparece en el título, el logotipo y la auditoría. */
  name: 'Sistema',

  /**
   * Identificador técnico en minúsculas y sin espacios.
   *
   * Se usa para la cookie, el rol de Postgres y las claves de `localStorage`.
   * **Cambiarlo después de tener datos rompe las sesiones abiertas y exige
   * renombrar el rol en la base**, así que conviene elegirlo bien de entrada.
   */
  slug: 'app',

  /** Dominio interno del usuario de sistema. Nunca recibe correo de verdad. */
  internalDomain: 'app.local',
} as const

/** Cookie de sesión. */
export const SESSION_COOKIE = `${APP.slug}_session`

/**
 * Rol de Postgres sin `BYPASSRLS` con el que corre la aplicación.
 *
 * Tiene que coincidir con el rol que crea la migración de RLS. Si se cambia
 * acá, hay que cambiarlo también en la base.
 */
export const APP_DB_ROLE = `${APP.slug}_app`

/** Prefijo de las preferencias que se guardan en el navegador. */
export const STORAGE_PREFIX = APP.slug
