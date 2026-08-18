import { z } from 'zod'

/**
 * Variables de entorno validadas al arrancar.
 *
 * Si falta algo o está mal, el proceso muere acá con un mensaje que dice
 * exactamente qué variable y por qué — no dentro de un flujo, tres pantallas
 * más adelante, con un `undefined` disfrazado.
 */

const driver = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  z.enum(values).default(fallback)

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),

    DATABASE_DRIVER: driver(['pglite', 'postgres'], 'pglite'),
    DATABASE_URL: z.string().url().optional(),
    PGLITE_DIR: z.string().default('.pglite'),

    AUTH_DRIVER: driver(['local', 'supabase'], 'local'),
    AUTH_SECRET: z.string().min(16, 'AUTH_SECRET necesita al menos 16 caracteres'),
    AUTH_SESSION_DAYS: z.coerce.number().int().positive().max(365).default(30),

    NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
    NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),

    // Puertos: los que hoy sólo tienen mock no aceptan otro valor. Que la app
    // falle al arrancar es mejor que descubrirlo a mitad de un flujo.
    SOCIAL_INSIGHTS_DRIVER: driver(['mock'], 'mock'),
    MESSAGING_DRIVER: driver(['mock'], 'mock'),
    PAYMENT_DRIVER: driver(['mock'], 'mock'),
    EMAIL_DRIVER: driver(['mock'], 'mock'),
    CALENDAR_DRIVER: driver(['mock'], 'mock'),
    AI_DRIVER: driver(['mock'], 'mock'),
    STORAGE_DRIVER: driver(['local', 'supabase'], 'local'),
    INVOICING_DRIVER: driver(['none'], 'none'),

    META_APP_ID: z.string().optional(),
    META_APP_SECRET: z.string().optional(),
    META_REDIRECT_URI: z.string().url().optional(),
    META_GRAPH_VERSION: z.string().default('v21.0'),

    TOKEN_ENCRYPTION_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i, 'TOKEN_ENCRYPTION_KEY debe ser 64 caracteres hexadecimales (32 bytes)'),

    CRON_SECRET: z.string().min(8),

    /**
     * Webhook que recibe los envíos de correo.
     *
     * el sistema arma el mensaje; quién lo recibe y cómo sale lo resuelve el flujo
     * del otro lado. Va en variable de entorno y no en el código porque la URL
     * cambia entre entornos y no debería requerir un despliegue.
     */
    EMAIL_WEBHOOK_URL: z.string().url().optional(),


    NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
    DEFAULT_TIMEZONE: z.string().default('America/Argentina/Buenos_Aires'),
    LOG_LEVEL: driver(['debug', 'info', 'warn', 'error'], 'info'),
  })
  // Dependencias entre variables: un driver que no puede funcionar tiene que
  // fallar acá, no en la primera request que lo use.
  .refine((e) => e.DATABASE_DRIVER !== 'postgres' || !!e.DATABASE_URL, {
    path: ['DATABASE_URL'],
    message: 'DATABASE_URL es obligatoria con DATABASE_DRIVER=postgres',
  })
  .refine((e) => e.AUTH_DRIVER !== 'supabase' || !!e.NEXT_PUBLIC_SUPABASE_URL, {
    path: ['NEXT_PUBLIC_SUPABASE_URL'],
    message: 'NEXT_PUBLIC_SUPABASE_URL es obligatoria con AUTH_DRIVER=supabase',
  })
  .refine((e) => e.STORAGE_DRIVER !== 'supabase' || !!e.SUPABASE_SERVICE_ROLE_KEY, {
    path: ['SUPABASE_SERVICE_ROLE_KEY'],
    message: 'SUPABASE_SERVICE_ROLE_KEY es obligatoria con STORAGE_DRIVER=supabase',
  })
  .refine((e) => e.SOCIAL_INSIGHTS_DRIVER !== 'meta' || (!!e.META_APP_ID && !!e.META_APP_SECRET), {
    path: ['META_APP_ID'],
    message: 'META_APP_ID y META_APP_SECRET son obligatorias con SOCIAL_INSIGHTS_DRIVER=meta',
  })
  .refine(
    (e) => e.NODE_ENV !== 'production' || !/^0+$/.test(e.TOKEN_ENCRYPTION_KEY),
    {
      path: ['TOKEN_ENCRYPTION_KEY'],
      message: 'En producción TOKEN_ENCRYPTION_KEY no puede ser el valor de ejemplo',
    },
  )

export type Env = z.infer<typeof schema>

function load(): Env {
  const parsed = schema.safeParse(process.env)
  if (parsed.success) return parsed.data

  const detail = parsed.error.issues
    .map((i) => `  · ${i.path.join('.') || '(raíz)'}: ${i.message}`)
    .join('\n')
  throw new Error(
    `Configuración inválida. Revisá tu .env (hay un .env.example completo al lado):\n${detail}\n`,
  )
}

let cached: Env | null = null

/**
 * Acceso perezoso: se valida la primera vez que alguien lo pide, no al importar
 * el módulo. Así los tests pueden armar su entorno antes de tocarlo.
 */
export function env(): Env {
  cached ??= load()
  return cached
}

/** Sólo para tests: fuerza una revalidación tras cambiar `process.env`. */
export function resetEnvCache(): void {
  cached = null
}

export const isProduction = (): boolean => env().NODE_ENV === 'production'
export const isTest = (): boolean => env().NODE_ENV === 'test'
