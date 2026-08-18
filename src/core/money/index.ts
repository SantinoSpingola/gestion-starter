/**
 * Money — dinero como tipo, no como número (P8, ADR-006).
 *
 * Reglas que este módulo garantiza:
 *   · el importe es SIEMPRE un entero de centavos (nunca float);
 *   · la moneda viaja pegada al importe;
 *   · sumar monedas distintas LANZA — no convierte en silencio;
 *   · la conversión es explícita y requiere una tasa datada.
 *
 * El negocio opera en USD y ARS a la vez y necesita ver ambas, así que la
 * moneda no se puede dar por sobreentendida en ninguna capa.
 */

export const CURRENCIES = ['USD', 'ARS'] as const
export type Currency = (typeof CURRENCIES)[number]

export function isCurrency(value: unknown): value is Currency {
  return typeof value === 'string' && (CURRENCIES as readonly string[]).includes(value)
}

export type Money = {
  /** Entero. Centavos. Puede ser negativo (reembolsos, ajustes). */
  readonly amount: number
  readonly currency: Currency
}

export class CurrencyMismatchError extends Error {
  constructor(
    readonly left: Currency,
    readonly right: Currency,
  ) {
    super(`No se pueden operar importes de monedas distintas: ${left} y ${right}`)
    this.name = 'CurrencyMismatchError'
  }
}

/** Construye desde centavos. Es el constructor canónico. */
export function money(amount: number, currency: Currency): Money {
  if (!Number.isInteger(amount)) {
    throw new TypeError(`Money espera centavos enteros, recibió ${amount}. Usá fromDecimal() si venís de un decimal.`)
  }
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Importe fuera del rango seguro: ${amount}`)
  }
  return { amount, currency }
}

export const zero = (currency: Currency): Money => money(0, currency)

/**
 * Construye desde una cantidad decimal de unidades (lo que escribe un humano
 * en un formulario: `1499.9` → 149990 centavos).
 */
export function fromDecimal(units: number, currency: Currency): Money {
  if (!Number.isFinite(units)) throw new TypeError(`Importe inválido: ${units}`)
  return money(roundHalfEven(units * 100), currency)
}

/**
 * Parsea lo que tipea un usuario en es-AR: "1.234,56", "$ 1.234,56", "1234.56".
 * Devuelve `null` si no es un importe — el que llama decide el mensaje.
 */
export function parseDecimal(input: string, currency: Currency): Money | null {
  const cleaned = input.replace(/[^\d,.\-]/g, '').trim()
  if (cleaned === '' || cleaned === '-') return null

  // El separador decimal es el que aparece último; todo lo anterior es de miles.
  const sepIndex = Math.max(cleaned.lastIndexOf(','), cleaned.lastIndexOf('.'))
  const parsed = sepIndex === -1 ? Number(cleaned) : Number(splitOnSeparator(cleaned, sepIndex))
  return Number.isFinite(parsed) ? fromDecimal(parsed, currency) : null
}

/**
 * Parte "1.234.567,89" en entero y decimales. El caso ambiguo es "1.234": en
 * es-AR el punto es separador de miles, así que un último grupo de exactamente
 * 3 dígitos precedido por punto se lee como miles, no como decimales.
 */
function splitOnSeparator(cleaned: string, sepIndex: number): string {
  const intPart = cleaned.slice(0, sepIndex).replace(/[.,]/g, '')
  const fracPart = cleaned.slice(sepIndex + 1)
  const isThousandsGroup = cleaned[sepIndex] === '.' && fracPart.length === 3 && !cleaned.includes(',')
  return isThousandsGroup ? `${intPart}${fracPart}` : `${intPart}.${fracPart}`
}

export const toDecimal = (m: Money): number => m.amount / 100

function assertSame(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency)
}

export function add(a: Money, b: Money): Money {
  assertSame(a, b)
  return money(a.amount + b.amount, a.currency)
}

export function subtract(a: Money, b: Money): Money {
  assertSame(a, b)
  return money(a.amount - b.amount, a.currency)
}

/** Multiplica por un factor arbitrario (comisiones, descuentos, impuestos). */
export function multiply(m: Money, factor: number): Money {
  if (!Number.isFinite(factor)) throw new TypeError(`Factor inválido: ${factor}`)
  return money(roundHalfEven(m.amount * factor), m.currency)
}

/** Porcentaje: `percent(venta, 12.5)` = comisión del 12,5 %. */
export const percent = (m: Money, pct: number): Money => multiply(m, pct / 100)

export const negate = (m: Money): Money => money(-m.amount, m.currency)
export const abs = (m: Money): Money => money(Math.abs(m.amount), m.currency)

export const isZero = (m: Money): boolean => m.amount === 0
export const isNegative = (m: Money): boolean => m.amount < 0
export const isPositive = (m: Money): boolean => m.amount > 0

export function compare(a: Money, b: Money): -1 | 0 | 1 {
  assertSame(a, b)
  return a.amount < b.amount ? -1 : a.amount > b.amount ? 1 : 0
}

export const equals = (a: Money, b: Money): boolean => a.currency === b.currency && a.amount === b.amount

/**
 * Suma una lista. Necesita la moneda explícita porque una lista vacía no tiene
 * cómo decirla, y devolver `null` obligaría a chequear en cada llamador.
 */
export function sum(items: readonly Money[], currency: Currency): Money {
  return items.reduce<Money>((acc, item) => add(acc, item), zero(currency))
}

/**
 * Agrupa por moneda. Es lo que necesitan los totales del dashboard: el negocio
 * factura en dos monedas y sumarlas a un solo número sería mentir.
 */
export function sumByCurrency(items: readonly Money[]): Partial<Record<Currency, Money>> {
  const totals: Partial<Record<Currency, Money>> = {}
  for (const item of items) {
    const current = totals[item.currency]
    totals[item.currency] = current ? add(current, item) : item
  }
  return totals
}

/**
 * Reparte un importe en `n` partes SIN perder ni inventar un centavo: los
 * centavos del resto se distribuyen de a uno entre las primeras partes.
 * Se usa en planes de cuotas y en el prorrateo de comisiones.
 */
export function allocate(m: Money, parts: number): Money[] {
  if (!Number.isInteger(parts) || parts < 1) throw new RangeError(`Cantidad de partes inválida: ${parts}`)
  const base = Math.trunc(m.amount / parts)
  let remainder = m.amount - base * parts
  const step = remainder >= 0 ? 1 : -1

  return Array.from({ length: parts }, () => {
    const extra = remainder !== 0 ? step : 0
    remainder -= extra
    return money(base + extra, m.currency)
  })
}

/** Reparte según pesos relativos, conservando el total exacto. */
export function allocateByRatios(m: Money, ratios: readonly number[]): Money[] {
  const total = ratios.reduce((a, b) => a + b, 0)
  if (total <= 0) throw new RangeError('Los pesos del reparto deben sumar más que cero')

  const shares = ratios.map((r) => Math.trunc((m.amount * r) / total))
  let remainder = m.amount - shares.reduce((a, b) => a + b, 0)
  const step = remainder >= 0 ? 1 : -1

  return shares.map((share) => {
    const extra = remainder !== 0 ? step : 0
    remainder -= extra
    return money(share + extra, m.currency)
  })
}

/**
 * Redondeo bancario (half-to-even). Evita el sesgo acumulado del `Math.round`
 * clásico, que siempre empuja el 0,5 para arriba: sobre miles de comisiones
 * calculadas eso se convierte en plata de verdad.
 */
export function roundHalfEven(value: number): number {
  const floor = Math.floor(value)
  const diff = value - floor
  if (diff > 0.5) return floor + 1
  if (diff < 0.5) return floor
  return floor % 2 === 0 ? floor : floor + 1
}

const FORMATTERS = new Map<string, Intl.NumberFormat>()

function formatter(currency: Currency, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${currency}:${JSON.stringify(options)}`
  let cached = FORMATTERS.get(key)
  if (!cached) {
    cached = new Intl.NumberFormat('es-AR', { currency, ...options })
    FORMATTERS.set(key, cached)
  }
  return cached
}

export type FormatOptions = {
  /** `code` → "USD 1.234,50" (default: la moneda nunca es ambigua). */
  display?: 'code' | 'symbol' | 'none'
  /** Oculta los centavos cuando son `,00`. Útil en tarjetas del kanban. */
  compactCents?: boolean
}

export function format(m: Money, options: FormatOptions = {}): string {
  const { display = 'code', compactCents = false } = options
  const hideCents = compactCents && m.amount % 100 === 0
  const digits = hideCents ? 0 : 2

  if (display === 'none') {
    return formatter(m.currency, {
      style: 'decimal',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(toDecimal(m))
  }

  return formatter(m.currency, {
    style: 'currency',
    currencyDisplay: display === 'code' ? 'code' : 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
    .format(toDecimal(m))
    // Intl mete un espacio duro entre código y número; en tablas densas molesta.
    .replace(/ /g, ' ')
}

/** Serialización estable para la base y para los payloads de eventos. */
export const toJSON = (m: Money): { amount: number; currency: Currency } => ({ ...m })

export function fromJSON(value: unknown): Money {
  if (typeof value !== 'object' || value === null) throw new TypeError('Money inválido')
  const { amount, currency } = value as Record<string, unknown>
  if (typeof amount !== 'number' || !isCurrency(currency)) throw new TypeError('Money inválido')
  return money(amount, currency)
}
