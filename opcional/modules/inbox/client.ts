/**
 * Segunda puerta del módulo, sólo para componentes de cliente (ADR-009).
 *
 * `index.ts` compone el repositorio y el adapter de mensajería, así que
 * importarlo desde un componente `'use client'` arrastraría Drizzle y el cliente
 * de Postgres al navegador. Acá sale únicamente dominio puro y tipos: nada que
 * toque la base ni la red.
 */

export {
  CONVERSATION_STATUSES,
  STATUS_LABELS,
  WAITING_ALERT_MINUTES,
  previewOf,
  waitingMinutes,
  type ConversationStatus,
  type MessageDirection,
  type MessageKind,
} from './domain/conversation'

export type {
  Channel,
  ConversationListItem,
  MessageRecord,
} from './application/repository'
