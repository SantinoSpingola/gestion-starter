import Link from 'next/link'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/core/ui/cn'
import { buildHref, type TableParams } from './filters'

/**
 * Tabla de datos.
 *
 * Server component a propósito: el orden, los filtros y la paginación viven en
 * la URL y los resuelve el servidor. Sin estado de cliente que sincronizar, sin
 * doble fuente de verdad, y la vista se puede compartir por link.
 *
 * Filas de 36px, header pegajoso, números a la derecha con cifras tabulares y
 * acciones que aparecen al pasar el mouse en vez de esconderse en un menú.
 */

export type Column<T> = {
  id: string
  header: string
  /** Si tiene `sortKey`, el header ordena. */
  sortKey?: string
  align?: 'left' | 'right'
  width?: string
  cell: (row: T) => ReactNode
}

type DataTableProps<T> = {
  rows: readonly T[]
  columns: readonly Column<T>[]
  params: TableParams
  total: number
  basePath: string
  rowKey: (row: T) => string
  rowHref?: (row: T) => string
  /** Se muestra en lugar de la tabla cuando no hay filas. */
  empty: ReactNode
  rowActions?: (row: T) => ReactNode
}

export function DataTable<T>({
  rows,
  columns,
  params,
  total,
  basePath,
  rowKey,
  rowHref,
  empty,
  rowActions,
}: DataTableProps<T>) {
  if (rows.length === 0) return <>{empty}</>

  const from = (params.page - 1) * params.size + 1
  const to = Math.min(params.page * params.size, total)
  const lastPage = Math.max(1, Math.ceil(total / params.size))

  return (
    <div className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-surface-sunken">
            <tr className="border-b border-border">
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  style={column.width ? { width: column.width } : undefined}
                  className={cn(
                    'label-caps h-8 px-3 font-medium whitespace-nowrap',
                    column.align === 'right' ? 'text-right' : 'text-left',
                  )}
                >
                  {column.sortKey ? <SortLink column={column} params={params} basePath={basePath} /> : column.header}
                </th>
              ))}
              {rowActions ? <th className="w-10" aria-label="Acciones" /> : null}
            </tr>
          </thead>

          <tbody>
            {rows.map((row) => {
              const href = rowHref?.(row)

              return (
                <tr
                  key={rowKey(row)}
                  className={cn(
                    'group border-b border-border transition-colors duration-[var(--duration)] ease-[var(--ease)] hover:bg-surface-hover',
                    // `relative` es obligatorio: sin él, la capa que hace
                    // clickeable la fila se posiciona contra el viewport y
                    // termina cubriendo la pantalla entera.
                    href && 'relative',
                  )}
                >
                  {columns.map((column, index) => (
                    <td
                      key={column.id}
                      className={cn(
                        'h-[var(--row-height)] px-3 align-middle',
                        column.align === 'right' && 'text-right [font-variant-numeric:tabular-nums]',
                      )}
                    >
                      {/* El link de la primera celda se estira sobre la fila: el
                          click abre la ficha y ⌘+click abre en pestaña nueva,
                          sin interceptar el click con JavaScript. Los controles
                          de las otras celdas quedan por encima gracias a `z`. */}
                      {href && index === 0 ? (
                        <Link
                          href={href}
                          className="block outline-none after:absolute after:inset-0 after:z-0"
                        >
                          {column.cell(row)}
                        </Link>
                      ) : (
                        <span className="relative z-10">{column.cell(row)}</span>
                      )}
                    </td>
                  ))}

                  {rowActions ? (
                    <td className="px-2 text-right">
                      <div className="opacity-0 transition-opacity duration-[var(--duration)] group-hover:opacity-100 focus-within:opacity-100">
                        {rowActions(row)}
                      </div>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-border px-4 py-2">
        <p className="text-xs text-fg-subtle">
          <span data-numeric>
            {from}–{to}
          </span>{' '}
          de <span data-numeric>{total.toLocaleString('es-AR')}</span>
        </p>

        <div className="flex items-center gap-1">
          <PageLink
            basePath={basePath}
            params={params}
            page={params.page - 1}
            disabled={params.page <= 1}
            label="Página anterior"
          >
            <ChevronLeft size={15} strokeWidth={1.5} />
          </PageLink>

          <span className="px-2 text-xs text-fg-muted" data-numeric>
            {params.page} / {lastPage}
          </span>

          <PageLink
            basePath={basePath}
            params={params}
            page={params.page + 1}
            disabled={params.page >= lastPage}
            label="Página siguiente"
          >
            <ChevronRight size={15} strokeWidth={1.5} />
          </PageLink>
        </div>
      </div>
    </div>
  )
}

function SortLink<T>({ column, params, basePath }: { column: Column<T>; params: TableParams; basePath: string }) {
  const active = params.sort === column.sortKey
  // Click en la columna activa invierte; en otra, arranca descendente.
  const dir = active && params.dir === 'desc' ? 'asc' : 'desc'

  return (
    <Link
      href={buildHref(basePath, { ...params, sort: column.sortKey, dir, page: 1 })}
      className={cn(
        'inline-flex items-center gap-1 transition-colors duration-[var(--duration)] hover:text-fg',
        active && 'text-fg',
      )}
    >
      {column.header}
      {active ? (
        params.dir === 'asc' ? (
          <ArrowUp size={11} strokeWidth={2} />
        ) : (
          <ArrowDown size={11} strokeWidth={2} />
        )
      ) : null}
    </Link>
  )
}

function PageLink({
  basePath,
  params,
  page,
  disabled,
  label,
  children,
}: {
  basePath: string
  params: TableParams
  page: number
  disabled: boolean
  label: string
  children: ReactNode
}) {
  const className = cn(
    'flex size-7 items-center justify-center rounded-[var(--radius-md)] border border-border',
    'transition-colors duration-[var(--duration)] ease-[var(--ease)]',
    disabled ? 'cursor-not-allowed text-fg-subtle opacity-40' : 'text-fg-muted hover:bg-surface-hover hover:text-fg',
  )

  if (disabled) {
    return (
      <span aria-disabled="true" aria-label={label} className={className}>
        {children}
      </span>
    )
  }

  return (
    <Link href={buildHref(basePath, { ...params, page })} aria-label={label} className={className}>
      {children}
    </Link>
  )
}
