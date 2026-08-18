import { describe, expect, it } from 'vitest'
import {
  DEFAULT_TIMEZONE,
  InvalidRangeError,
  contains,
  dateRange,
  dayKeys,
  dayRange,
  formatDuration,
  formatRelative,
  formatShortDate,
  monthKeys,
  periodRange,
  previousRange,
  rangeDays,
} from './index'

const utc = (iso: string) => new Date(iso)

describe('DateRange', () => {
  it('rechaza un rango dado vuelta en vez de aceptarlo en silencio', () => {
    expect(() => dateRange(utc('2026-03-10T00:00:00Z'), utc('2026-03-01T00:00:00Z'))).toThrow(InvalidRangeError)
  })

  it('es semiabierto: el instante final no pertenece al rango', () => {
    const r = dateRange(utc('2026-03-01T00:00:00Z'), utc('2026-03-02T00:00:00Z'))
    expect(contains(r, utc('2026-03-01T00:00:00Z'))).toBe(true)
    expect(contains(r, utc('2026-03-01T23:59:59Z'))).toBe(true)
    expect(contains(r, utc('2026-03-02T00:00:00Z'))).toBe(false)
  })

  it('un día calendario en Buenos Aires arranca a las 03:00 UTC', () => {
    const r = dayRange(utc('2026-03-15T18:00:00Z'), DEFAULT_TIMEZONE)
    expect(r.from.toISOString()).toBe('2026-03-15T03:00:00.000Z')
    expect(r.to.toISOString()).toBe('2026-03-16T03:00:00.000Z')
  })

  it('el día calendario depende de la zona, no del instante UTC', () => {
    // 02:00 UTC del 16 todavía es 15 de marzo en Buenos Aires (UTC-3).
    const ba = dayRange(utc('2026-03-16T02:00:00Z'), DEFAULT_TIMEZONE)
    expect(ba.from.toISOString()).toBe('2026-03-15T03:00:00.000Z')

    const mx = dayRange(utc('2026-03-16T02:00:00Z'), 'America/Mexico_City')
    expect(mx.from.toISOString()).toBe('2026-03-15T06:00:00.000Z')
  })
})

describe('períodos del dashboard', () => {
  const now = utc('2026-03-15T18:00:00Z')

  it('"7d" cubre 7 días incluyendo hoy', () => {
    expect(rangeDays(periodRange('7d', now))).toBe(7)
    expect(rangeDays(periodRange('30d', now))).toBe(30)
    expect(rangeDays(periodRange('hoy', now))).toBe(1)
  })

  it('el mes actual arranca el día 1 en zona local', () => {
    const r = periodRange('mes_actual', now)
    expect(r.from.toISOString()).toBe('2026-03-01T03:00:00.000Z')
  })

  it('el período anterior tiene la misma duración y termina donde arranca el actual', () => {
    const actual = periodRange('30d', now)
    const anterior = previousRange(actual)
    expect(anterior.to).toEqual(actual.from)
    expect(rangeDays(anterior)).toBe(rangeDays(actual))
  })
})

describe('series temporales', () => {
  it('12m produce 13 claves de mes (el mes actual incluido)', () => {
    const keys = monthKeys(periodRange('12m', utc('2026-03-15T18:00:00Z')))
    expect(keys).toHaveLength(13)
    expect(keys[0]).toBe('2025-03')
    expect(keys.at(-1)).toBe('2026-03')
  })

  it('produce una clave de día por día, sin huecos ni repetidos', () => {
    const keys = dayKeys(periodRange('30d', utc('2026-03-15T18:00:00Z')))
    expect(keys).toHaveLength(30)
    expect(new Set(keys).size).toBe(30)
    expect(keys.at(-1)).toBe('2026-03-15')
  })
})

describe('formato', () => {
  it('la fecha corta omite el año cuando es el actual', () => {
    const now = utc('2026-03-20T12:00:00Z')
    expect(formatShortDate(utc('2026-03-12T12:00:00Z'), DEFAULT_TIMEZONE, now)).toBe('12 mar')
    expect(formatShortDate(utc('2025-11-03T12:00:00Z'), DEFAULT_TIMEZONE, now)).toContain("'25")
  })

  it.each([
    [0.4, 'ahora'],
    [9, '9 min'],
    [59, '59 min'],
    [60, '1 h'],
    [1439, '23 h'],
    [1440, '1 d'],
    [60 * 24 * 45, '1 m'],
  ])('formatea %i minutos como %s', (minutes, expected) => {
    expect(formatDuration(minutes)).toBe(expected)
  })

  it('distingue pasado de futuro', () => {
    const now = utc('2026-03-15T12:00:00Z')
    expect(formatRelative(utc('2026-03-15T11:30:00Z'), now)).toBe('hace 30 min')
    expect(formatRelative(utc('2026-03-15T14:00:00Z'), now)).toBe('en 2 h')
  })
})
