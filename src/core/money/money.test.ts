import { describe, expect, it } from 'vitest'
import {
  CurrencyMismatchError,
  add,
  allocate,
  allocateByRatios,
  compare,
  format,
  fromDecimal,
  fromJSON,
  money,
  multiply,
  parseDecimal,
  percent,
  roundHalfEven,
  subtract,
  sum,
  sumByCurrency,
  toDecimal,
  zero,
} from './index'

describe('construcción', () => {
  it('rechaza importes que no son centavos enteros', () => {
    expect(() => money(10.5, 'USD')).toThrow(TypeError)
  })

  it('convierte decimales de usuario a centavos', () => {
    expect(fromDecimal(1499.9, 'USD')).toEqual({ amount: 149990, currency: 'USD' })
    expect(fromDecimal(0.1, 'USD').amount).toBe(10)
  })

  it('no pierde centavos con los decimales que rompen el punto flotante', () => {
    // 19.99 * 100 === 1998.9999999999998 en IEEE-754.
    expect(fromDecimal(19.99, 'USD').amount).toBe(1999)
    expect(fromDecimal(1.005, 'USD').amount).toBe(100)
    expect(fromDecimal(4997, 'USD').amount).toBe(499700)
  })
})

describe('aritmética', () => {
  it('suma y resta dentro de la misma moneda', () => {
    expect(add(money(1000, 'USD'), money(250, 'USD')).amount).toBe(1250)
    expect(subtract(money(1000, 'ARS'), money(1500, 'ARS')).amount).toBe(-500)
  })

  it('LANZA al operar monedas distintas en vez de convertir en silencio', () => {
    expect(() => add(money(100, 'USD'), money(100, 'ARS'))).toThrow(CurrencyMismatchError)
    expect(() => subtract(money(100, 'USD'), money(100, 'ARS'))).toThrow(CurrencyMismatchError)
    expect(() => compare(money(100, 'USD'), money(100, 'ARS'))).toThrow(CurrencyMismatchError)
  })

  it('calcula comisiones sin sesgo de redondeo', () => {
    // 12,5 % sobre USD 997 = USD 124,625 → 12462 o 12463 según el redondeo.
    expect(percent(money(99700, 'USD'), 12.5).amount).toBe(12462)
    expect(multiply(money(333, 'USD'), 3).amount).toBe(999)
  })

  it('suma listas y devuelve cero para la lista vacía', () => {
    expect(sum([money(100, 'USD'), money(200, 'USD')], 'USD').amount).toBe(300)
    expect(sum([], 'ARS')).toEqual(zero('ARS'))
  })

  it('agrupa por moneda en vez de mezclarlas en un total falso', () => {
    const totals = sumByCurrency([money(100, 'USD'), money(5000, 'ARS'), money(50, 'USD')])
    expect(totals.USD?.amount).toBe(150)
    expect(totals.ARS?.amount).toBe(5000)
  })
})

describe('redondeo bancario', () => {
  it('redondea el 0,5 hacia el par', () => {
    expect(roundHalfEven(0.5)).toBe(0)
    expect(roundHalfEven(1.5)).toBe(2)
    expect(roundHalfEven(2.5)).toBe(2)
    expect(roundHalfEven(3.5)).toBe(4)
    expect(roundHalfEven(-1.5)).toBe(-2)
    expect(roundHalfEven(-2.5)).toBe(-2)
  })

  it('no acumula sesgo sobre muchas operaciones', () => {
    // Con Math.round clásico esta suma se iría 500 centavos para arriba.
    const total = Array.from({ length: 1000 }, (_, i) => roundHalfEven(i + 0.5)).reduce((a, b) => a + b, 0)
    const exact = Array.from({ length: 1000 }, (_, i) => i + 0.5).reduce((a, b) => a + b, 0)
    expect(Math.abs(total - exact)).toBeLessThanOrEqual(500)
  })
})

describe('reparto', () => {
  it('reparte sin perder ni inventar un centavo', () => {
    const parts = allocate(money(10000, 'USD'), 3)
    expect(parts.map((p) => p.amount)).toEqual([3334, 3333, 3333])
    expect(sum(parts, 'USD').amount).toBe(10000)
  })

  it('reparte importes negativos (reembolsos) conservando el total', () => {
    const parts = allocate(money(-10000, 'USD'), 3)
    expect(sum(parts, 'USD').amount).toBe(-10000)
  })

  it('reparte por pesos relativos conservando el total', () => {
    const parts = allocateByRatios(money(100000, 'ARS'), [1, 1, 1])
    expect(sum(parts, 'ARS').amount).toBe(100000)

    const uneven = allocateByRatios(money(99700, 'USD'), [70, 20, 10])
    expect(sum(uneven, 'USD').amount).toBe(99700)
  })

  it('un plan de 12 cuotas suma exactamente el precio del producto', () => {
    const precio = fromDecimal(1997, 'USD')
    const cuotas = allocate(precio, 12)
    expect(cuotas).toHaveLength(12)
    expect(sum(cuotas, 'USD')).toEqual(precio)
  })
})

describe('parseo de lo que tipea un usuario', () => {
  it.each([
    ['1234,56', 123456],
    ['1.234,56', 123456],
    ['$ 1.234,56', 123456],
    ['1234.56', 123456],
    ['USD 4.997,00', 499700],
    ['997', 99700],
    ['1.234', 123400], // punto como separador de miles (es-AR)
    ['-500,25', -50025],
  ])('parsea %s', (input, expected) => {
    expect(parseDecimal(input, 'USD')?.amount).toBe(expected)
  })

  it('devuelve null para lo que no es un importe', () => {
    expect(parseDecimal('', 'USD')).toBeNull()
    expect(parseDecimal('abc', 'USD')).toBeNull()
  })
})

describe('formato', () => {
  it('muestra siempre la moneda porque el negocio opera en dos', () => {
    expect(format(money(123450, 'USD'))).toContain('USD')
    expect(format(money(123450, 'ARS'))).toContain('ARS')
  })

  it('usa separadores es-AR', () => {
    expect(format(money(123456789, 'USD'), { display: 'none' })).toBe('1.234.567,89')
  })

  it('oculta los centavos redondos cuando se pide compacto', () => {
    expect(format(money(99700, 'USD'), { display: 'none', compactCents: true })).toBe('997')
    expect(format(money(99750, 'USD'), { display: 'none', compactCents: true })).toBe('997,50')
  })
})

describe('serialización', () => {
  it('va y vuelve sin perder información', () => {
    const original = money(-4997, 'ARS')
    expect(fromJSON(JSON.parse(JSON.stringify(original)))).toEqual(original)
  })

  it('rechaza payloads con moneda desconocida', () => {
    expect(() => fromJSON({ amount: 100, currency: 'EUR' })).toThrow(TypeError)
    expect(() => fromJSON(null)).toThrow(TypeError)
  })

  it('toDecimal es el inverso de fromDecimal', () => {
    expect(toDecimal(fromDecimal(1997.5, 'USD'))).toBe(1997.5)
  })
})
