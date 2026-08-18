import { type ScryptOptions, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'

/**
 * Hash de contraseñas con `scrypt` del núcleo de Node (ADR-003).
 *
 * Sin dependencias nativas: argon2 y bcrypt necesitan compilar, lo que rompe en
 * Windows y en builds de CI livianos. `scrypt` es memory-hard y viene en el
 * runtime, que es exactamente lo que hace falta acá.
 *
 * Formato almacenado: `scrypt$N$r$p$salt$hash` (todo en hexadecimal). Los
 * parámetros viajan con el hash para poder subirlos después sin invalidar las
 * contraseñas existentes.
 */

/** `promisify` pierde la sobrecarga con opciones, así que se envuelve a mano. */
function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, derived) => {
      if (error) reject(error)
      else resolve(derived)
    })
  })
}

/** ~64 MB de memoria por verificación: caro para quien prueba de a millones. */
const PARAMS = { N: 2 ** 16, r: 8, p: 1, keyLength: 32 } as const
const MAX_MEMORY = 256 * 1024 * 1024
const SALT_BYTES = 16

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 8) throw new Error('La contraseña necesita al menos 8 caracteres')

  const salt = randomBytes(SALT_BYTES)
  const derived = await scrypt(password.normalize('NFKC'), salt, PARAMS.keyLength, {
    N: PARAMS.N,
    r: PARAMS.r,
    p: PARAMS.p,
    maxmem: MAX_MEMORY,
  })

  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('hex'), derived.toString('hex')].join('$')
}

/**
 * Verifica en tiempo constante. Ante cualquier anomalía devuelve `false` en vez
 * de lanzar: un hash corrupto no debe distinguirse de una contraseña incorrecta,
 * porque esa diferencia es información para quien ataca.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  if (!stored) return false

  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false

  const [, nRaw, rRaw, pRaw, saltHex, hashHex] = parts
  const N = Number(nRaw)
  const r = Number(rRaw)
  const p = Number(pRaw)
  if (!saltHex || !hashHex || !Number.isInteger(N) || !Number.isInteger(r) || !Number.isInteger(p)) return false

  try {
    const expected = Buffer.from(hashHex, 'hex')
    const derived = await scrypt(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), expected.length, {
      N,
      r,
      p,
      maxmem: MAX_MEMORY,
    })

    return derived.length === expected.length && timingSafeEqual(derived, expected)
  } catch {
    return false
  }
}
