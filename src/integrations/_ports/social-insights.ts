import type { Result } from '@/core/result'

/**
 * `SocialInsightsPort` — lectura de métricas de Instagram y Facebook.
 *
 * Es el único puerto con implementación real prevista (Iteración 5). El
 * vocabulario de acá es NUESTRO, no el de Meta (P5): hablamos de `reach`,
 * `interactions` y `followers`, y que sea el adapter el que se rompa —y se
 * arregle en un solo archivo— cuando Meta vuelva a cambiar de opinión.
 *
 * Contexto que justifica esta separación: la API de Insights cambió sus
 * métricas dos veces en los últimos 18 meses y en 2026 Meta quitó el conteo de
 * vistas de las consultas de posts individuales.
 */

export type SocialPlatform = 'instagram' | 'facebook'

export type SocialAccount = {
  externalId: string
  platform: SocialPlatform
  username: string
  name: string
  accountType: string
  followers: number
  avatarUrl: string | null
}

export type SocialPostKind = 'post' | 'reel' | 'story' | 'video' | 'carousel'

export type SocialPost = {
  externalId: string
  platform: SocialPlatform
  kind: SocialPostKind
  permalink: string
  thumbnailUrl: string | null
  caption: string
  publishedAt: Date
}

/**
 * Métricas normalizadas al vocabulario propio. Nunca los nombres de Meta.
 *
 * `views` y `likes` viven aparte de `interactions` a propósito: son las dos
 * que se miran primero al evaluar un video, y agregarlas dentro de un total
 * las vuelve imposibles de leer. `interactions` sigue existiendo como suma
 * para el resumen de cuenta.
 */
export type MetricName =
  | 'reach'
  | 'impressions'
  | 'views'
  | 'profile_visits'
  | 'followers'
  | 'link_clicks'
  | 'interactions'
  | 'likes'
  | 'saves'
  | 'shares'
  | 'comments'

export type MetricPoint = {
  metric: MetricName
  value: number
  /** Día calendario `yyyy-MM-dd` en la zona del tenant. */
  date: string
  /**
   * Versión de la DEFINICIÓN de la métrica. Cuando Meta cambia qué cuenta como
   * "alcance", sube este número: el histórico viejo sigue siendo comparable
   * entre sí y el gráfico puede advertir el corte (P5, ADR-002 de Iteración 5).
   */
  definitionVersion: number
}

/** Una métrica que el proveedor dejó de devolver. La UI lo muestra; no rompe. */
export type UnavailableMetric = {
  metric: MetricName
  reason: string
}

export type InsightsResponse<T> = {
  data: T
  unavailable: UnavailableMetric[]
}

export type SocialInsightsPort = {
  readonly name: string

  /** Cuentas a las que el token da acceso. */
  listAccounts(token: AccessToken): Promise<Result<SocialAccount[]>>

  /** Métricas de la cuenta, día por día. */
  accountMetrics(
    token: AccessToken,
    input: { accountId: string; from: Date; to: Date },
  ): Promise<Result<InsightsResponse<MetricPoint[]>>>

  /** Publicaciones del período, para poder atribuirles leads. */
  listPosts(
    token: AccessToken,
    input: { accountId: string; from: Date; to: Date; limit?: number },
  ): Promise<Result<SocialPost[]>>

  /** Métricas por publicación. */
  postMetrics(
    token: AccessToken,
    input: { accountId: string; postIds: string[] },
  ): Promise<Result<InsightsResponse<Record<string, MetricPoint[]>>>>

  /** Renueva el token largo. Meta los vence y hay que avisarlo, no descubrirlo. */
  refreshToken(token: AccessToken): Promise<Result<AccessToken>>
}

export type AccessToken = {
  value: string
  expiresAt: Date | null
  scopes: string[]
}
