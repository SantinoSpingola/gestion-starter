import { z } from 'zod'

/**
 * Estado de una vista de tabla, serializado en la URL.
 *
 * Que viva en la querystring y no en el estado de React es deliberado: la vista
 * se puede compartir por mensaje, guardar en favoritos y sobrevive a un F5. Es la
 * diferencia entre una tabla y una herramienta de trabajo.
 */

export const tableParams = z.object({
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  size: z.coerce.number().int().pipe(z.union([z.literal(25), z.literal(50), z.literal(100)])).default(25),
  sort: z.string().max(40).optional(),
  dir: z.enum(['asc', 'desc']).default('desc'),
  tags: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(',').filter(Boolean) : undefined)),
  country: z.string().length(2).toUpperCase().optional(),
  estado: z.enum(['activos', 'baja']).optional(),
})

export type TableParams = z.infer<typeof tableParams>

/**
 * Lee la querystring sin lanzar nunca: un parámetro corrupto en un link
 * compartido tiene que degradar al default, no romper la pantalla.
 */
export function readTableParams(searchParams: Record<string, string | string[] | undefined>): TableParams {
  const flat: Record<string, string> = {}
  for (const [key, value] of Object.entries(searchParams)) {
    const first = Array.isArray(value) ? value[0] : value
    if (first !== undefined) flat[key] = first
  }

  const parsed = tableParams.safeParse(flat)
  return parsed.success ? parsed.data : tableParams.parse({})
}

/** Convierte la página 1-based de la URL en el offset que espera el repositorio. */
export function toPage(params: TableParams): { offset: number; limit: number } {
  return { offset: (params.page - 1) * params.size, limit: params.size }
}

/** Arma el href de una vista, omitiendo lo que ya es el default. */
export function buildHref(base: string, params: Partial<TableParams>): string {
  // Tabla en vez de una cadena de `if`: cada parámetro declara cómo se
  // serializa y cuándo se omite por ser el default, en un solo lugar.
  const encoders: { [K in keyof TableParams]: (value: NonNullable<TableParams[K]>) => string | null } = {
    q: (value) => value || null,
    page: (value) => (value > 1 ? String(value) : null),
    size: (value) => (value === 25 ? null : String(value)),
    sort: (value) => value || null,
    dir: (value) => (params.sort ? value : null),
    tags: (value) => (value.length > 0 ? value.join(',') : null),
    country: (value) => value || null,
    estado: (value) => value,
  }

  const search = new URLSearchParams()
  for (const [key, encode] of Object.entries(encoders)) {
    const value = params[key as keyof TableParams]
    if (value === undefined || value === null) continue

    const encoded = (encode as (input: unknown) => string | null)(value)
    if (encoded !== null) search.set(key, encoded)
  }

  const query = search.toString()
  return query ? `${base}?${query}` : base
}

export type ActiveChip = { key: keyof TableParams; label: string; value: string }

/** Filtros activos, para mostrarlos como chips con "x". */
export function activeChips(params: TableParams): ActiveChip[] {
  const chips: ActiveChip[] = []

  if (params.q) chips.push({ key: 'q', label: 'Búsqueda', value: params.q })
  if (params.country) chips.push({ key: 'country', label: 'País', value: params.country })
  if (params.tags?.length) chips.push({ key: 'tags', label: 'Etiquetas', value: params.tags.join(', ') })
  if (params.estado) {
    chips.push({ key: 'estado', label: 'Estado', value: params.estado === 'baja' ? 'Dados de baja' : 'Activos' })
  }

  return chips
}
