import { loggerFor } from '@/core/logger'
import type {
  AIPort,
  CalendarPort,
  EmailPort,
  InvoicingPort,
  MessagingPort,
  PaymentPort,
  PortName,
  SocialInsightsPort,
  StoragePort,
} from '@/integrations/_ports'
import {
  createMockStorage,
  mockAI,
  mockCalendar,
  mockEmail,
  mockMessaging,
  mockPayment,
  mockSocialInsights,
  unavailableInvoicing,
} from '@/integrations/mock'

/**
 * Registro de adapters: traduce configuración a implementación.
 *
 * Es el único lugar del sistema que conoce a la vez un puerto y sus adapters
 * concretos. Un módulo pide `ports().socialInsights` y no sabe —ni le importa—
 * si del otro lado hay Meta o un mock.
 *
 * La app arranca entera sin una sola credencial: todos los defaults son `mock`.
 */

const log = loggerFor('integrations')

export type Ports = {
  socialInsights: SocialInsightsPort
  messaging: MessagingPort
  payment: PaymentPort
  email: EmailPort
  calendar: CalendarPort
  ai: AIPort
  storage: StoragePort
  invoicing: InvoicingPort
}

let cached: Ports | null = null

function build(): Ports {
  // Todos los puertos arrancan en su mock, que es funcional: las pantallas se
  // usan enteras sin una sola credencial (P4). Al escribir un adapter real, el
  // cambio es de una línea acá y de un valor en `.env`:
  //
  //     const config = env()
  //     messaging: config.MESSAGING_DRIVER === 'evolution' ? evolutionMessaging : mockMessaging,
  //
  // y sumar ese nombre a la lista del driver en `src/core/config/env.ts`, que
  // es lo que hace fallar al arrancar en vez de a mitad de un flujo.
  const ports: Ports = {
    socialInsights: mockSocialInsights,
    messaging: mockMessaging,
    payment: mockPayment,
    email: mockEmail,
    calendar: mockCalendar,
    ai: mockAI,
    storage: createMockStorage(),
    invoicing: unavailableInvoicing,
  }

  log.info('Puertos resueltos', Object.fromEntries(Object.entries(ports).map(([k, v]) => [k, v.name])))
  return ports
}

export function ports(): Ports {
  cached ??= build()
  return cached
}

export function port<K extends PortName>(name: K): Ports[K] {
  return ports()[name]
}

/** Estado de cada puerto, para la pantalla de Configuración → Integraciones. */
export type PortStatus = {
  port: PortName
  label: string
  driver: string
  /** `real` habla con un proveedor; `mock` simula; `none` no tiene driver. */
  mode: 'real' | 'mock' | 'none'
  description: string
}

const LABELS: Record<PortName, { label: string; description: string }> = {
  socialInsights: { label: 'Instagram y Facebook', description: 'Alcance, interacciones y seguidores' },
  messaging: { label: 'WhatsApp y mensajería', description: 'Envío y recepción de mensajes' },
  payment: { label: 'Cobros', description: 'Hotmart, Mercado Pago y Stripe' },
  email: { label: 'Email', description: 'Transaccional y campañas' },
  calendar: { label: 'Agenda', description: 'Llamadas de cierre' },
  ai: { label: 'Inteligencia artificial', description: 'Resúmenes, clasificación y sugerencias' },
  storage: { label: 'Archivos', description: 'Material de apoyo y adjuntos' },
  invoicing: { label: 'Facturación electrónica', description: 'ARCA — sin driver instalado' },
}

export function portStatuses(): PortStatus[] {
  const resolved = ports()
  return (Object.keys(LABELS) as PortName[]).map((name) => {
    const driver = resolved[name].name
    return {
      port: name,
      ...LABELS[name],
      driver,
      mode: driver === 'none' ? 'none' : driver === 'mock' ? 'mock' : 'real',
    }
  })
}

/** Sólo para tests: permite inyectar dobles. */
export function overridePorts(overrides: Partial<Ports>): void {
  cached = { ...ports(), ...overrides }
}

export function resetPorts(): void {
  cached = null
}
