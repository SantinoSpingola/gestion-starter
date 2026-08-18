/**
 * Event bus interno (P3, ADR-004).
 *
 * Uso desde un caso de uso:
 *
 *   await withTenant(ctx, async (tx) => {
 *     const contact = await repo.insert(tx, data)
 *     await publish(tx, contactCreated, { tenantId, aggregateId: contact.id, payload })
 *   })
 *
 * Y desde un módulo que quiere reaccionar, en su `events.ts`:
 *
 *   registerHandler({ name: 'contacts.timeline', events: ['lead.created'], handle })
 */
export { defineEvent, type DomainEvent, type EventDefinition, type EventHandler, type PayloadOf } from './types'
export { MAX_ATTEMPTS, RETRY_SCHEDULE_MINUTES, nextRetryAt } from './types'
export { publish, type PublishInput } from './publish'
export { registerHandler, registerHandlers, handlersFor, allHandlers, clearHandlers } from './registry'
export {
  dispatchPending,
  listFailed,
  retryFailed,
  countPending,
  type DispatchReport,
  type FailedEntry,
} from './dispatcher'
