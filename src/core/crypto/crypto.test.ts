import { describe, expect, it } from 'vitest'
import { decrypt, encrypt } from './index'

describe('cifrado de secretos', () => {
  it('lo que se cifra se recupera igual', () => {
    const secreto = 'EAAG1234tokenLargoDeMeta...'
    expect(decrypt(encrypt(secreto))).toBe(secreto)
  })

  it('el mismo texto cifrado dos veces da resultados distintos', () => {
    // El IV es aleatorio por cifrado. Si dos cifrados del mismo valor dieran lo
    // mismo, alguien con acceso a la base podría deducir que dos cuentas
    // comparten token sin descifrar nada.
    expect(encrypt('mismo-valor')).not.toBe(encrypt('mismo-valor'))
  })

  it('un texto alterado no se descifra: falla', () => {
    // GCM autentica además de cifrar. Sin esto, modificar la base devolvería
    // basura en silencio en vez de un error.
    const cifrado = encrypt('token-original')
    const alterado = cifrado.slice(0, -2) + (cifrado.endsWith('00') ? '11' : '00')

    expect(() => decrypt(alterado)).toThrow()
  })

  it('un formato que no es el nuestro se rechaza con un mensaje claro', () => {
    expect(() => decrypt('no-es-un-secreto-cifrado')).toThrow(/formato/i)
  })

  it('soporta acentos y símbolos', () => {
    const secreto = 'ñandú-café-€-🦅'
    expect(decrypt(encrypt(secreto))).toBe(secreto)
  })
})
