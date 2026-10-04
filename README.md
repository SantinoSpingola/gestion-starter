# Starter de sistemas de gestión

Base para construir un sistema de gestión multi-tenant con Next.js. Es el core
extraído de un sistema real que está en producción ([Órbita](https://github.com/SantinoSpingola/orbita-crm)): todo lo que hay acá se
escribió resolviendo un problema concreto, y lo que era específico de ese
negocio se sacó.

**Qué trae:** identidad, sesiones, permisos, aislamiento por tenant con RLS,
bus de eventos persistido, dinero, tiempo, puertos de integración con mocks
funcionales, sistema de diseño y navegación componible.

**Qué no trae:** ningún módulo de negocio. Ésa es tu parte.

## Arrancar

```bash
pnpm install
cp .env.example .env
pnpm db:generate    # genera la migración inicial desde src/schema.ts
pnpm seed
pnpm dev
```

Con los valores por defecto no hace falta ninguna credencial externa: la base
es PGlite (Postgres en WASM, en proceso) y todos los puertos usan sus mocks.

Entrás con `dueno@app.local` / `demo1234`.

## Los ocho principios

El código está escrito para sostener estas ocho reglas. Si una decisión tuya
las contradice, la que está mal es la decisión.

1. **Monolito modular con fronteras reales.** No carpetas que se llaman
   módulos: fronteras que ESLint hace cumplir (`eslint-plugin-boundaries`).
2. **Los módulos se hablan por su `index.ts` o por eventos.** Nunca importando
   el interior de otro módulo.
3. **Bus de eventos persistido.** Los eventos van a la base en la misma
   transacción que el cambio que los produjo (transactional outbox).
4. **Puertos y adapters con mocks funcionales.** Un mock que no permite usar la
   pantalla completa no es un mock, es un stub.
5. **Capa anticorrupción.** La forma de un proveedor externo no entra al
   sistema: se traduce en el borde.
6. **Multi-tenant desde el schema.** `tenant_id` en cada tabla y RLS que lo
   hace cumplir en la base, no en el código.
7. **Configuración sobre código.** Agregar un módulo es agregar una línea en
   `src/app/navigation.ts` y otra en `src/schema.ts`.
8. **El dinero y el tiempo son tipos.** Nunca `number` para plata ni `string`
   para fechas.

## Mapa

```
src/
  core/          la plataforma. No conoce ningún dominio de negocio.
    auth/        sesiones, contraseñas (scrypt), guardas de página
    config/      app.ts (identidad) y env.ts (variables validadas al arrancar)
    crypto/      AES-256-GCM para secretos recuperables
    db/          drivers, tenant context (RLS), migraciones, schema del core
    events/      bus persistido, handlers idempotentes, reintentos
    money/       importes como enteros + moneda explícita
    navigation/  registro que arman los módulos; el sidebar sale de acá
    rbac/        permisos, roles, actor del sistema
    time/        zonas horarias, rangos, formato
    ui/          sistema de diseño
  integrations/
    _ports/      las interfaces. El sistema sólo conoce esto.
    registry.ts  qué adapter atiende cada puerto, según el entorno
  modules/       TU DOMINIO. Arranca vacío.
  app/           Next.js. La capa que compone.
opcional/        piezas listas para copiar a src/ cuando las necesites
```

## Agregar tu primer módulo

Un módulo tiene siempre la misma forma:

```
src/modules/<nombre>/
  domain/            reglas puras, sin base de datos, con tests
  application/       casos de uso; reciben sus dependencias, devuelven Result
  infrastructure/    schema.ts y el repositorio
  index.ts           la ÚNICA puerta: qué exporta el módulo y su navegación
  client.ts          segunda puerta, sólo para componentes de cliente (ADR-009)
```

Y se conecta en tres lugares, nada más:

1. `src/schema.ts` → `export * from '@/modules/<nombre>/infrastructure/schema'`
2. `src/app/navigation.ts` → agregar su `ModuleNavigation` al arreglo
3. `src/core/rbac/permissions.ts` → declarar sus permisos

## `opcional/`

Piezas completas y probadas que no todos los sistemas necesitan. Se copian a
`src/` cuando hacen falta:

- `integrations/evolution/` — WhatsApp por Evolution API, con su ACL
- `modules/inbox/` — contact center: conversaciones, mensajes, respuesta
- `app/conversaciones/` — la pantalla del contact center

Si copiás `modules/inbox/`, necesitás también `integrations/evolution/`, sumar
sus permisos, su línea en `src/schema.ts` y su navegación.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `pnpm dev` | servidor de desarrollo (Turbopack) |
| `pnpm typecheck` | TypeScript en modo estricto |
| `pnpm lint` | ESLint, incluidas las fronteras entre módulos |
| `pnpm test` | tests unitarios (Vitest) |
| `pnpm db:generate` | genera migraciones desde `src/schema.ts` |
| `pnpm db:push` | aplica las migraciones (sirve para los dos drivers) |
| `pnpm db:check` | verifica que la base coincida con el schema |
| `pnpm seed` | datos de demostración (`--reset` para reemplazar) |
| `pnpm verify` | typecheck + lint + test + db:check |

## Producción

`DATABASE_DRIVER=postgres` con el pooler de Supabase en el **puerto 6543**
(modo transacción) y `AUTH_SECRET` de 32+ caracteres. El puerto 5432 admite 15
clientes y no los recicla: en serverless se agota y la aplicación entera deja
de responder. Está explicado en `.env.example`.
