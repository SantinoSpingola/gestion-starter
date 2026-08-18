# Instrucciones para trabajar en este repositorio

Esto es un **starter**: el core de un sistema de gestión multi-tenant, sin
ningún módulo de negocio. Todo lo que hay acá funciona y está probado. Tu
trabajo es agregar el dominio encima, no reescribir la base.

## Antes de escribir código

1. Leé `README.md`. Es corto y dice dónde vive cada cosa.
2. Corré `pnpm install && cp .env.example .env && pnpm db:generate && pnpm seed && pnpm dev`.
   Si eso no funciona, arreglá eso antes que nada.
3. Mirá `src/core/rbac/permissions.ts`, `src/app/navigation.ts` y `src/schema.ts`:
   son los tres puntos donde se enchufa un módulo.

## Los ocho principios (no negociables)

1. **Monolito modular con fronteras reales**, sostenidas por `eslint-plugin-boundaries`.
2. **Los módulos se hablan por `index.ts` o por eventos.** Nunca importando el interior de otro.
3. **Bus de eventos persistido**: el evento se escribe en la misma transacción que el cambio.
4. **Puertos y adapters con mocks funcionales**: la pantalla se usa entera sin credenciales.
5. **Capa anticorrupción**: la forma del proveedor externo se traduce en el borde.
6. **Multi-tenant desde el schema**: `tenant_id` en cada tabla, RLS en la base.
7. **Configuración sobre código**: agregar un módulo son tres líneas, no un refactor.
8. **El dinero y el tiempo son tipos**: `Money` y las utilidades de `core/time`. Nunca `number` para plata.

## Prohibido

- `any`, `@ts-ignore`, `console.log`, aserciones `!`.
- Pantallas "próximamente", botones sin handler, enlaces a rutas que no existen.
- TODOs huérfanos: o lo hacés, o no lo mencionás.
- Código de relleno: si una función no hace algo real, no va.
- Tocar `src/core` para acomodar un caso particular de un módulo. Si el core no
  alcanza, el core está mal pensado o el módulo lo está usando mal.

## Forma de un módulo

```
src/modules/<nombre>/
  domain/            reglas puras, cero I/O, con tests
  application/       casos de uso; reciben deps, devuelven Result<T, AppError>
  infrastructure/    schema.ts + repositorio
  index.ts           única puerta: contrato público + ModuleNavigation
  client.ts          segunda puerta, sólo dominio y tipos, para componentes de cliente
```

Y se enchufa en tres lugares:

1. `src/schema.ts` → `export * from '@/modules/<n>/infrastructure/schema'`
2. `src/app/navigation.ts` → su `ModuleNavigation`
3. `src/core/rbac/permissions.ts` → sus permisos

## Orden de trabajo dentro de un módulo

Siempre el mismo, porque es el que deja tests que valen algo:

1. `domain/` con sus tests. Sin base de datos, sin framework.
2. `infrastructure/schema.ts` + migración (`pnpm db:generate`).
3. `application/` con los casos de uso.
4. `index.ts` que compone.
5. La pantalla en `src/app/(app)/…`.
6. `pnpm verify`.

## Antes de decir que algo está listo

```bash
pnpm verify
```

typecheck + lint + tests + consistencia de schema y RLS. Si no pasa, no está
listo. Y probá la pantalla en el navegador: que compile no significa que sirva.
