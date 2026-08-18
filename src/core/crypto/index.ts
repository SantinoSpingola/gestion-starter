import 'server-only'
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { env } from '@/core/config/env'

/**
 * Cifrado simétrico para secretos de terceros que hay que poder **recuperar**.
 *
 * No confundir con el hash de contraseñas: una contraseña se verifica y nunca
 * se recupera, por eso va con scrypt en un solo sentido. Un token de acceso de
 * Meta hay que poder leerlo para llamarlos, así que se cifra y se descifra.
 *
 * AES-256-GCM: además de cifrar, **autentica**. Si alguien modifica el texto
 * cifrado en la base, el descifrado falla en vez de devolver basura silenciosa.
 *
 * Formato guardado: `iv:tag:ciphertext`, todo en hexadecimal. El IV es aleatorio
 * por cada cifrado — reutilizarlo con GCM rompe la garantía por completo.
 */

const ALGORITMO = 'aes-256-gcm'
const IV_BYTES = 12

const clave = (): Buffer => Buffer.from(env().TOKEN_ENCRYPTION_KEY, 'hex')

export function encrypt(plaintext: string): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv(ALGORITMO, clave(), iv)

  const cifrado = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()

  return `${iv.toString('hex')}:${tag.toString('hex')}:${cifrado.toString('hex')}`
}

/**
 * Descifra lo que produjo `encrypt`.
 *
 * Lanza si el texto fue alterado o si la clave cambió — y eso es lo correcto:
 * un token corrupto no se puede "manejar", significa que algo grave pasó.
 */
export function decrypt(stored: string): string {
  const partes = stored.split(':')
  if (partes.length !== 3) throw new Error('Formato de secreto cifrado inválido')

  const [ivHex, tagHex, cifradoHex] = partes as [string, string, string]

  const decipher = createDecipheriv(ALGORITMO, clave(), Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'))

  return Buffer.concat([decipher.update(Buffer.from(cifradoHex, 'hex')), decipher.final()]).toString('utf8')
}
