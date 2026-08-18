import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { CheckCircle2 } from 'lucide-react'
import { getSession } from '@/core/auth'
import { countPending, listFailed } from '@/core/events'
import { can } from '@/core/rbac'
import { Badge } from '@/core/ui/badge'
import { EmptyState, PageHeader } from '@/core/ui/page-header'
import { DispatchButton, RetryButton } from './buttons'

export const metadata: Metadata = { title: 'Eventos' }

/**
 * Cola de fallidos del event bus (ADR-004).
 *
 * Es la pantalla que evita que el bus sea una caja negra: si un handler se
 * rompió, acá se ve cuál, con qué error y cuántas veces lo intentó. Sin esto, un
 * evento perdido se descubre semanas después por un dato que no cuadra.
 */
export default async function EventsPage() {
  const session = await getSession()
  if (!session) redirect('/login')
  if (!can(session.actor, 'eventos:ver')) redirect('/sin-acceso')

  const [failed, counts] = await Promise.all([
    listFailed(session.actor.tenantId),
    countPending(session.actor.tenantId),
  ])

  const canRetry = can(session.actor, 'eventos:reintentar')

  return (
    <div>
      <PageHeader
        title="Eventos"
        description="Todo lo que pasa en el sistema se publica acá. Los handlers que fallaron esperan una decisión."
        actions={canRetry ? <DispatchButton /> : null}
      />

      <div className="grid gap-3 px-5 pb-4 sm:grid-cols-3">
        <Stat label="En proceso" value={counts.pending} />
        <Stat label="Fallidos" value={counts.failed} tone={counts.failed > 0 ? 'danger' : 'neutral'} />
        <Stat label="Agotados" value={failed.length} tone={failed.length > 0 ? 'warning' : 'neutral'} />
      </div>

      <div className="px-5 pb-10">
        {failed.length === 0 ? (
          <div className="rounded-[var(--radius-lg)] border border-border bg-surface">
            <EmptyState
              icon={CheckCircle2}
              title="No hay nada trabado"
              description="Todos los handlers procesaron sus eventos. Si alguno falla, va a aparecer acá con su error y su contador de intentos."
            />
          </div>
        ) : (
          <ul className="grid gap-2">
            {failed.map((entry) => (
              <li
                key={`${entry.eventId}-${entry.handlerName}`}
                className="rounded-[var(--radius-lg)] border border-border bg-surface p-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <code className="font-mono text-sm text-fg">{entry.eventType}</code>
                      <Badge tone="danger">{entry.attempts} intentos</Badge>
                      <span className="text-xs text-fg-subtle">
                        handler <code className="font-mono">{entry.handlerName}</code>
                      </span>
                    </div>

                    <p className="mt-1 text-xs text-fg-subtle">
                      {entry.aggregateType} · <code className="font-mono">{entry.aggregateId}</code> ·{' '}
                      <time dateTime={entry.occurredAt.toISOString()}>{entry.occurredAt.toLocaleString('es-AR')}</time>
                    </p>

                    {entry.lastError ? (
                      <pre className="mt-2 max-w-full overflow-x-auto rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2 py-1.5 font-mono text-xs whitespace-pre-wrap text-[var(--danger-fg)]">
                        {entry.lastError}
                      </pre>
                    ) : null}
                  </div>

                  {canRetry ? <RetryButton eventId={entry.eventId} handlerName={entry.handlerName} /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'neutral' | 'danger' | 'warning' }) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface px-3 py-2.5">
      <p className="label-caps">{label}</p>
      <p
        className={`mt-0.5 text-2xl font-semibold ${
          tone === 'danger' ? 'text-[var(--danger-fg)]' : tone === 'warning' ? 'text-[var(--warning-fg)]' : 'text-fg'
        }`}
        data-numeric
      >
        {value}
      </p>
    </div>
  )
}
