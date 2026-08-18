/**
 * Tiempo — siempre con zona horaria explícita (P8).
 *
 * Reglas:
 *   · en la base todo es `timestamptz` y se guarda en UTC;
 *   · la zona de presentación la define el tenant (y, para un contacto, la suya);
 *   · un rango de fechas es un value object, no dos parámetros sueltos que el
 *     que llama puede pasar al revés.
 */
import { addDays, addMonths, differenceInMinutes, endOfDay, startOfDay, subDays, subMonths } from 'date-fns'
import { formatInTimeZone, fromZonedTime, toZonedTime } from 'date-fns-tz'
import { es } from 'date-fns/locale'

export const DEFAULT_TIMEZONE = 'America/Argentina/Buenos_Aires'

/** Rango semiabierto [from, to). Semiabierto para que los rangos consecutivos no se pisen. */
export type DateRange = {
  readonly from: Date
  readonly to: Date
  readonly timeZone: string
}

export class InvalidRangeError extends Error {
  constructor(from: Date, to: Date) {
    super(`Rango inválido: el fin (${to.toISOString()}) no puede ser anterior al inicio (${from.toISOString()})`)
    this.name = 'InvalidRangeError'
  }
}

export function dateRange(from: Date, to: Date, timeZone: string = DEFAULT_TIMEZONE): DateRange {
  if (to.getTime() < from.getTime()) throw new InvalidRangeError(from, to)
  return { from, to, timeZone }
}

/** El día calendario completo en la zona indicada, expresado en instantes UTC. */
export function dayRange(day: Date, timeZone: string = DEFAULT_TIMEZONE): DateRange {
  const local = toZonedTime(day, timeZone)
  return dateRange(
    fromZonedTime(startOfDay(local), timeZone),
    fromZonedTime(addDays(startOfDay(local), 1), timeZone),
    timeZone,
  )
}

export type PresetPeriod = 'hoy' | '7d' | '30d' | '90d' | '12m' | 'mes_actual' | 'anio_actual'

export const PERIOD_LABELS: Readonly<Record<PresetPeriod, string>> = {
  hoy: 'Hoy',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
  '90d': 'Últimos 90 días',
  '12m': 'Últimos 12 meses',
  mes_actual: 'Mes actual',
  anio_actual: 'Año actual',
}

/** Los períodos del selector global del dashboard, resueltos contra "ahora". */
export function periodRange(period: PresetPeriod, now: Date = new Date(), timeZone = DEFAULT_TIMEZONE): DateRange {
  const local = toZonedTime(now, timeZone)
  const endOfToday = fromZonedTime(addDays(startOfDay(local), 1), timeZone)
  const from = (d: Date): DateRange => dateRange(fromZonedTime(startOfDay(d), timeZone), endOfToday, timeZone)

  switch (period) {
    case 'hoy':
      return from(local)
    case '7d':
      return from(subDays(local, 6))
    case '30d':
      return from(subDays(local, 29))
    case '90d':
      return from(subDays(local, 89))
    case '12m':
      return from(subMonths(local, 12))
    case 'mes_actual':
      return from(new Date(local.getFullYear(), local.getMonth(), 1))
    case 'anio_actual':
      return from(new Date(local.getFullYear(), 0, 1))
  }
}

/**
 * El período inmediatamente anterior, de la misma duración. Es lo que hace
 * posible el "vs. período anterior" de cada KPI sin cálculos ad hoc en la UI.
 */
export function previousRange(range: DateRange): DateRange {
  const span = range.to.getTime() - range.from.getTime()
  return dateRange(new Date(range.from.getTime() - span), range.from, range.timeZone)
}

export const contains = (range: DateRange, instant: Date): boolean =>
  instant.getTime() >= range.from.getTime() && instant.getTime() < range.to.getTime()

export const rangeDays = (range: DateRange): number =>
  Math.round((range.to.getTime() - range.from.getTime()) / 86_400_000)

/** Serie de claves `yyyy-MM` que cubre el rango. Base de los gráficos de 12 meses. */
export function monthKeys(range: DateRange): string[] {
  const keys: string[] = []
  let cursor = startOfDay(toZonedTime(range.from, range.timeZone))
  cursor = new Date(cursor.getFullYear(), cursor.getMonth(), 1)
  const last = toZonedTime(range.to, range.timeZone)

  while (cursor.getTime() < last.getTime()) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`)
    cursor = addMonths(cursor, 1)
  }
  return keys
}

/** Serie de claves `yyyy-MM-dd`. Base de los snapshots diarios de métricas. */
export function dayKeys(range: DateRange): string[] {
  const keys: string[] = []
  let cursor = startOfDay(toZonedTime(range.from, range.timeZone))
  const last = toZonedTime(range.to, range.timeZone)

  while (cursor.getTime() < last.getTime()) {
    keys.push(formatInTimeZone(fromZonedTime(cursor, range.timeZone), range.timeZone, 'yyyy-MM-dd'))
    cursor = addDays(cursor, 1)
  }
  return keys
}

export const dayKey = (instant: Date, timeZone = DEFAULT_TIMEZONE): string =>
  formatInTimeZone(instant, timeZone, 'yyyy-MM-dd')

export const monthKey = (instant: Date, timeZone = DEFAULT_TIMEZONE): string =>
  formatInTimeZone(instant, timeZone, 'yyyy-MM')

// ── Formato de presentación ──────────────────────────────────────────────────

/** Fecha corta de tabla: "12 mar", con el año sólo si no es el actual. */
export function formatShortDate(instant: Date, timeZone = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  const sameYear = formatInTimeZone(instant, timeZone, 'yyyy') === formatInTimeZone(now, timeZone, 'yyyy')
  return formatInTimeZone(instant, timeZone, sameYear ? 'd MMM' : "d MMM ''yy", { locale: es })
}

/** Fecha completa para el tooltip: "12/03/2026 14:35". */
export const formatFullDate = (instant: Date, timeZone = DEFAULT_TIMEZONE): string =>
  formatInTimeZone(instant, timeZone, 'dd/MM/yyyy HH:mm', { locale: es })

export const formatDateOnly = (instant: Date, timeZone = DEFAULT_TIMEZONE): string =>
  formatInTimeZone(instant, timeZone, 'dd/MM/yyyy')

/**
 * Duración compacta para cronómetros y antigüedades: "3 min", "2 h", "4 d".
 * Es lo que va en la tarjeta del kanban y en el cronómetro de primera respuesta,
 * donde el espacio es escaso y el número tiene que leerse de un vistazo.
 */
export function formatDuration(minutes: number): string {
  const abs = Math.abs(Math.round(minutes))
  if (abs < 1) return 'ahora'
  if (abs < 60) return `${abs} min`
  if (abs < 60 * 24) return `${Math.floor(abs / 60)} h`
  const days = Math.floor(abs / (60 * 24))
  return days < 30 ? `${days} d` : `${Math.floor(days / 30)} m`
}

export const minutesSince = (instant: Date, now: Date = new Date()): number => differenceInMinutes(now, instant)

/** "hace 3 min" / "en 2 h", para timelines y próximas acciones. */
export function formatRelative(instant: Date, now: Date = new Date()): string {
  const diff = minutesSince(instant, now)
  if (Math.abs(diff) < 1) return 'recién'
  return diff > 0 ? `hace ${formatDuration(diff)}` : `en ${formatDuration(diff)}`
}

export { addDays, addMonths, endOfDay, startOfDay, subDays, subMonths, toZonedTime, fromZonedTime }
