import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { FlatCompat } from '@eslint/eslintrc'
import tseslint from 'typescript-eslint'
import boundaries from 'eslint-plugin-boundaries'

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) })

/**
 * Fronteras de arquitectura (P1, P2 y sección 5.1 del prompt).
 *
 * Los tipos se declaran del más específico al más general: `boundaries` asigna
 * a cada archivo el PRIMER patrón que matchea, así que el orden importa.
 */
const elements = [
  { type: 'ports', pattern: 'src/integrations/_ports', mode: 'folder' },
  { type: 'integration', pattern: 'src/integrations/*', mode: 'folder', capture: ['provider'] },
  { type: 'module-index', pattern: 'src/modules/*/index.ts', mode: 'file', capture: ['module'] },
  { type: 'module-events', pattern: 'src/modules/*/events.ts', mode: 'file', capture: ['module'] },
  // Segunda puerta, sólo para componentes de cliente: dominio puro y tipos (ADR-009).
  { type: 'module-client', pattern: 'src/modules/*/client.ts', mode: 'file', capture: ['module'] },
  { type: 'module-domain', pattern: 'src/modules/*/domain', mode: 'folder', capture: ['module'] },
  { type: 'module-application', pattern: 'src/modules/*/application', mode: 'folder', capture: ['module'] },
  /**
   * El schema es su propio tipo, y va ANTES que `module-infrastructure` para
   * que gane la coincidencia más específica.
   *
   * Existe por una sola razón: las claves foráneas entre módulos. Una
   * oportunidad que apunta a un contacto borrado es un bug de datos, y la
   * integridad la tiene que garantizar el motor. Declarar la FK exige nombrar la
   * tabla de destino (ADR-010).
   *
   * Lo que sigue prohibido —y es lo que P2 realmente protege— es **consultar**
   * la tabla de otro módulo: eso lo bloquea la regla de `module-infrastructure`.
   */
  { type: 'module-schema', pattern: 'src/modules/*/infrastructure/schema.ts', mode: 'file', capture: ['module'] },
  { type: 'module-infrastructure', pattern: 'src/modules/*/infrastructure', mode: 'folder', capture: ['module'] },
  { type: 'module-ui', pattern: 'src/modules/*/ui', mode: 'folder', capture: ['module'] },
  { type: 'core', pattern: 'src/core/*', mode: 'folder', capture: ['area'] },
  { type: 'app', pattern: 'src/app', mode: 'folder' },
]

/** Atajo: "lo mismo, pero del mismo módulo que el archivo que importa". */
const sameModule = (type) => [type, { module: '${from.module}' }]

const elementTypeRules = [
  // ── core: genérico y reutilizable. No conoce el dominio NI a los proveedores.
  // Es la regla que permite extraer `src/core` a un paquete npm sin tocar nada.
  { from: ['core'], allow: ['core'] },

  // ── puertos: sólo interfaces. Pueden apoyarse en tipos del core (Money, Result).
  { from: ['ports'], allow: ['core'] },

  // ── adapters: implementan un puerto traduciendo el modelo externo (ACL, P5).
  // Se ven entre sí porque el registro elige entre ellos según configuración.
  { from: ['integration'], allow: ['ports', 'core', 'integration'] },

  // ── dominio: reglas de negocio puras, cero I/O. No conoce infraestructura ni UI.
  { from: ['module-domain'], allow: [sameModule('module-domain'), 'core'] },

  // ── aplicación: orquesta el dominio y habla con puertos, nunca con proveedores.
  {
    from: ['module-application'],
    allow: [
      sameModule('module-domain'),
      sameModule('module-application'),
      sameModule('module-events'),
      'core',
      'ports',
      'module-index', // ← la puerta a otro módulo (P2)
      'module-client', // ← su equivalente para el cliente (ADR-009)
    ],
  },

  /**
   * ── schema: sólo declaraciones de tablas.
   *
   * Puede nombrar el schema de otro módulo para declarar una clave foránea, y
   * nada más. No importa casos de uso, ni repositorios, ni dominio ajeno.
   */
  {
    from: ['module-schema'],
    allow: ['module-schema', sameModule('module-domain'), 'core'],
  },

  // ── infraestructura: repositorios e implementaciones de los puertos del módulo.
  {
    from: ['module-infrastructure'],
    allow: [
      sameModule('module-domain'),
      sameModule('module-application'),
      sameModule('module-infrastructure'),
      sameModule('module-schema'),
      sameModule('module-events'),
      'core',
      'ports',
    ],
  },

  // ── UI del módulo: consume casos de uso, nunca repositorios.
  {
    from: ['module-ui'],
    allow: [
      sameModule('module-domain'),
      sameModule('module-application'),
      sameModule('module-ui'),
      'core',
      'module-index',
    ],
  },

  // ── index.ts: superficie pública. Arma el módulo, así que ve todo lo suyo.
  {
    from: ['module-index'],
    allow: [
      sameModule('module-domain'),
      sameModule('module-application'),
      sameModule('module-infrastructure'),
      sameModule('module-schema'),
      sameModule('module-ui'),
      sameModule('module-events'),
      'core',
      'ports',
      // La puerta a otro módulo. Es EXACTAMENTE lo que P2 permite: importar de
      // B por su index.ts, nunca su interior.
      'module-index',
      // El index.ts es la raíz de composición DEL MÓDULO: es quien elige qué
      // adapter concreto recibe cada caso de uso. Por eso ve el registro de
      // integraciones, y por eso `app` no necesita ver la infraestructura.
      'integration',
    ],
  },

  { from: ['module-events'], allow: [sameModule('module-domain'), 'core'] },

  // ── client.ts: la puerta para componentes de cliente (ADR-009).
  // Sólo dominio puro y tipos. Nunca casos de uso ni infraestructura: si esto
  // pudiera ver `application`, arrastraría la base de datos al bundle, que es
  // exactamente el problema que vino a resolver.
  { from: ['module-client'], allow: [sameModule('module-domain'), sameModule('module-application'), 'core'] },

  // ── app: capa fina. Compone UI de módulos y nunca toca su infraestructura.
  { from: ['app'], allow: ['app', 'core', 'module-index', 'module-client', 'module-ui', 'ports'] },
]

export default tseslint.config(
  {
    ignores: [
      '.next/**',
      // Directorios de build alternativos (`distDir`), para que `pnpm verify`
      // y el servidor de desarrollo no se pisen entre sí. Generan el mismo
      // código de salida que `.next/` y por eso no se lintean tampoco.
      '.next-build/**',
      '.next-verify/**',
      'node_modules/**',
      // Código listo para copiar a `src/`, no para compilar acá.
      'opcional/**',
      '.pglite/**',
      'drizzle/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
    ],
  },

  ...compat.extends('next/core-web-vitals'),
  ...tseslint.configs.recommendedTypeChecked,

  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Sección 6.2: cero `any`, cero `@ts-ignore`, cero `console.log`.
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-ignore': true, 'ts-expect-error': 'allow-with-description', 'ts-nocheck': true },
      ],
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
      'no-console': 'error',
      'no-restricted-syntax': [
        'error',
        {
          selector: "CallExpression[callee.object.name='Math'][callee.property.name='random']",
          message: 'Usá crypto.randomUUID() o el generador determinístico del seed.',
        },
      ],
      eqeqeq: ['error', 'smart'],
      'max-lines': ['error', { max: 300, skipBlankLines: true, skipComments: true }],
      'max-depth': ['error', 3],
      complexity: ['error', 12],
    },
  },

  // Reglas de fronteras: la arquitectura la hace cumplir una máquina.
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': elements,
      'boundaries/include': ['src/**/*.{ts,tsx}'],
      'import/resolver': { typescript: { alwaysTryTypes: true } },
    },
    rules: {
      'boundaries/element-types': [
        'error',
        { default: 'disallow', message: '${file.type} no puede importar ${dependency.type}', rules: elementTypeRules },
      ],
      // Refuerzo explícito de P2: a un módulo se entra por su index.ts y por nada más.
      'boundaries/entry-point': [
        'error',
        {
          default: 'disallow',
          rules: [
            { target: ['module-index', 'module-client', 'module-events', 'core', 'ports', 'integration', 'app'], allow: '**' },
            { target: ['module-ui'], allow: '**' },
            { target: ['module-domain', 'module-application', 'module-infrastructure'], allow: '**' },
            // El schema es un único archivo; quien puede verlo, lo ve entero.
            { target: ['module-schema'], allow: '**' },
          ],
        },
      ],
    },
  },

  // Sólo `src/core/db` puede tocar el cliente crudo (ADR-005).
  {
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/core/db/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/core/db/client', '@/core/db/client'],
              message: 'Accedé a la base por withTenant() o withSystem(). Ver ADR-005.',
            },
          ],
        },
      ],
    },
  },

  // Tests y scripts: sin restricciones de fronteras ni de tamaño.
  {
    files: ['**/*.test.ts', '**/*.test.tsx', 'e2e/**/*.ts', 'scripts/**/*.ts', 'src/core/db/seed/**/*.ts'],
    rules: {
      'boundaries/element-types': 'off',
      'boundaries/entry-point': 'off',
      'max-lines': 'off',
      'no-console': 'off',
      'no-restricted-syntax': 'off',
      // Los tests SÍ necesitan cerrar la conexión y armar la base a mano.
      'no-restricted-imports': 'off',
      complexity: 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
    },
  },

  {
    files: ['*.mjs', '*.ts', 'scripts/**/*.ts'],
    ...tseslint.configs.disableTypeChecked,
  },
)
