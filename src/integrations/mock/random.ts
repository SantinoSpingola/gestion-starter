/**
 * Generador determinístico.
 *
 * Los mocks y el seed no usan `Math.random`: con la misma semilla producen
 * exactamente los mismos datos. Eso hace que un gráfico se vea igual entre
 * corridas, que un test que falla se pueda reproducir, y que la demo no cambie
 * de números cada vez que se recarga.
 */

export type Rng = {
  /** Flotante en [0, 1). */
  next(): number
  /** Entero en [min, max]. */
  int(min: number, max: number): number
  /** Flotante en [min, max). */
  float(min: number, max: number): number
  /** Un elemento cualquiera de la lista. */
  pick<T>(items: readonly T[]): T
  /** `true` con la probabilidad dada. */
  chance(probability: number): boolean
}

/** `mulberry32`: rápido, sin dependencias y con buena distribución. */
export function createRng(seed: string | number): Rng {
  let state = typeof seed === 'number' ? seed : hashString(seed)

  const next = (): number => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }

  const int = (min: number, max: number): number => Math.floor(next() * (max - min + 1)) + min

  return {
    next,
    int,
    float: (min, max) => next() * (max - min) + min,
    pick: <T>(items: readonly T[]): T => {
      const item = items[int(0, items.length - 1)]
      if (item === undefined) throw new RangeError('pick() sobre una lista vacía')
      return item
    },
    chance: (probability) => next() < probability,
  }
}

function hashString(value: string): number {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}
