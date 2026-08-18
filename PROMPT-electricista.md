# Sistema de gestión para una empresa electricista

> Este archivo ES el prompt. Pegalo entero como primer mensaje en un chat nuevo
> de Claude Code abierto en esta carpeta, o simplemente decile al agente:
> `leé PROMPT-electricista.md y seguilo`.

---

## Contexto

Vas a construir un sistema de gestión para una **empresa electricista
independiente**. No arrancás de cero: estás parado dentro de un starter kit
probado, y existe una base de conocimiento escrita a partir de un sistema del
mismo tipo que ya está en producción.

**Starter kit (el código):** esta misma carpeta, `C:\Users\santi\Desktop\gestion-starter`
**Base de conocimiento (el porqué):** `C:\Users\santi\Desktop\sistema de gestion juli\Sistemas de gestion`

### Cómo usar esas dos fuentes sin quemar tokens

El kit es la fuente de verdad del código. El vault es la fuente de verdad de
las decisiones. **No leas el vault entero**: son 80+ notas y no las necesitás.

Orden de lectura obligatorio, y nada más que esto para arrancar:

1. `CLAUDE.md` (de esta carpeta) — las reglas de trabajo
2. `README.md` (de esta carpeta) — qué trae y dónde está cada cosa
3. `Sistemas de gestion/07 - Próximo sistema/Orden de construcción.md`
4. `Sistemas de gestion/07 - Próximo sistema/Qué reutilizar y qué no.md`

Después, **bajo demanda y sólo cuando el problema aparezca**:

- Vas a modelar dinero o impuestos → `05 - Patrones reutilizables/` (nota de Money)
- Vas a modelar fechas y horarios → `05 - Patrones reutilizables/` (nota de tiempo)
- Vas a conectar WhatsApp → `04 - Errores y soluciones/` (notas de Evolution y LID)
- Vas a desplegar → `04 - Errores y soluciones/` (nota del pooler de Supabase)
- Dudás de una decisión de arquitectura → `03 - Decisiones/` (el ADR puntual)

Usá `00 - Inicio/Índice general.md` como mapa cuando no sepas qué nota abrir.
**Leer una nota entera de 400 líneas para confirmar algo que ya sabés es
exactamente lo que hay que evitar.**

## Primer paso

Este archivo vive **dentro del starter kit**. Antes de tocar nada, decidí dónde
vas a trabajar.

**Opción A — sacar una copia (recomendada).** El kit queda intacto para el
próximo sistema que se quiera armar con esta base:

```powershell
robocopy "C:\Users\santi\Desktop\gestion-starter" "C:\Users\santi\Desktop\electricista" /E /XD node_modules .pglite .next .git
```

`robocopy` termina con **código 1 cuando copió bien** — no es un error, es su
forma de decir "copié archivos". Si tu herramienta lo reporta como fallo,
ignoralo y verificá mirando la carpeta: tienen que aparecer unos 120 archivos,
con `opcional/` y `.env.example`, y sin `node_modules`.

Después abrí un chat en `C:\Users\santi\Desktop\electricista` y seguí ahí.

**Opción B — trabajar en esta carpeta.** Más directo, pero el kit deja de ser
reutilizable: se convierte en el sistema del electricista. Elegila sólo si no
pensás armar otro sistema con esta base.

En cualquiera de las dos, arrancá el proyecto y comprobá que anda **antes de
escribir una sola línea**:

```powershell
pnpm install
Copy-Item .env.example .env
pnpm db:generate
pnpm seed
pnpm dev
```

Verificá en el navegador que entrás con `dueno@app.local` / `demo1234`. Después
editá `src/core/config/app.ts` y poné el nombre real del sistema.

## Qué tiene que hacer el sistema

Cinco capacidades. En este orden, porque cada una se apoya en la anterior.

### 1. Clientes

Personas y empresas a las que se les factura. Nombre, teléfono, mail,
**una o varias direcciones** (un consorcio tiene varios edificios), notas.
Historial: qué trabajos se le hicieron, cuánto se le facturó, qué quedó
pendiente.

La dirección es una entidad, no un campo de texto: la agenda y los
presupuestos la referencian.

### 2. Materiales

Catálogo con precio de costo, margen y precio de venta. Unidad de medida
(metro, unidad, rollo, caja). El precio cambia seguido y hacia arriba: hay que
guardar **desde cuándo rige cada precio**, porque un presupuesto de hace un mes
se hizo con el precio de hace un mes y eso tiene que poder explicarse.

Un presupuesto viejo nunca cambia de total porque cambió una lista de precios.

### 3. Presupuestos

Un presupuesto tiene **ítems de material** e **ítems de mano de obra**, y un
total. La mano de obra se carga por hora o como monto fijo. Estados:
borrador → enviado → aceptado / rechazado / vencido.

Reglas que importan:

- Los importes se congelan al emitir. Si el cobre sube 20 % mañana, el
  presupuesto enviado ayer sigue diciendo lo mismo.
- Un presupuesto tiene fecha de validez y vence solo.
- Aceptar un presupuesto es lo que crea el trabajo en la agenda: es el punto
  donde el sistema deja de ser un cotizador y pasa a ser una operación.

### 4. Agenda

Calendario de trabajos. Cada entrada: cliente, dirección, fecha, franja
horaria, quién va, estado (programado / en curso / hecho / reprogramado), y el
presupuesto del que salió si salió de uno.

Vistas: día, semana y "lo de hoy" con las direcciones en orden. La vista del
día es la que se mira parado en la calle, desde un teléfono: tiene que ser
legible ahí antes que linda en un monitor.

Las fechas son **fechas con zona horaria explícita**, nunca strings.

### 5. Contact center

WhatsApp del negocio, con las conversaciones dentro del sistema y vinculadas al
cliente. **Ya está construido**: está en `opcional/modules/inbox/`,
`opcional/integrations/evolution/` y `opcional/app/conversaciones/`. Se copia a
`src/`, se le suman sus permisos, su línea en `src/schema.ts` y su navegación.
No lo reescribas.

## Módulos

```
src/modules/
  clientes/       clientes y sus direcciones
  materiales/     catálogo y precios con vigencia
  presupuestos/   ítems, totales, estados, vencimiento
  agenda/         trabajos programados
  inbox/          (copiado de opcional/)
```

Las relaciones entre módulos son por `index.ts` o por eventos. Un presupuesto
NO consulta la tabla de clientes: le pide al módulo `clientes` los datos que
necesita. Está explicado en el ADR-010 del vault.

Eventos que importan: `presupuesto.aceptado` es el que le dice a `agenda` que
tiene que existir un trabajo. Ese es el corazón del sistema.

## Cómo trabajás

Iterás. Cada iteración es un módulo completo y usable, no una capa horizontal
de todos los módulos.

**Una iteración termina cuando:**

1. `pnpm verify` pasa (typecheck + lint + tests + consistencia de schema y RLS)
2. La pantalla se puede usar de punta a punta en el navegador, con datos del seed
3. No quedó ni un enlace a una pantalla inexistente ni un botón sin handler

Recién ahí pasás a la siguiente.

**Orden:**

| # | Iteración | Termina cuando |
| --- | --- | --- |
| 1 | Clientes | Se puede dar de alta un cliente con dos direcciones y encontrarlo buscando |
| 2 | Materiales | Se puede cargar un material, cambiarle el precio, y ver desde cuándo rige cada uno |
| 3 | Presupuestos | Se arma un presupuesto con materiales y mano de obra, se emite y el total queda congelado |
| 4 | Agenda | Aceptar un presupuesto crea el trabajo, y la vista del día lo muestra con su dirección |
| 5 | Contact center | Entra un mensaje de WhatsApp, se responde desde el sistema y queda atado al cliente |

**Dentro de cada iteración, siempre el mismo orden:** dominio puro con tests →
schema y migración → casos de uso → `index.ts` → pantalla → `pnpm verify`.

## Reglas que no se negocian

Están en `CLAUDE.md` del kit y valen igual acá:

- Cero `any`, cero `@ts-ignore`, cero `console.log`, cero aserciones `!`
- Cero pantallas "próximamente", cero botones sin handler, cero TODOs huérfanos
- Cero código de relleno: si una función no hace algo real, no va
- El dinero es `Money` (enteros + moneda), nunca `number`
- Las fechas llevan zona horaria explícita
- Los casos de uso devuelven `Result<T, AppError>`; las excepciones son para lo excepcional
- No toques `src/core` para acomodar un caso particular de un módulo

## Decisiones que tomás vos

No me preguntes por: nombres de tablas, campos, forma de las pantallas,
librerías, estructura de carpetas dentro de un módulo, textos de la interfaz.
Decidís y documentás en `docs/DECISIONS.md` con una línea: qué decidiste y por
qué.

**Sí frenás y preguntás** cuando:

- Necesitás una credencial (WhatsApp, base de datos de producción)
- Una regla del negocio admite dos lecturas que dan sistemas distintos —por
  ejemplo, si el IVA va incluido o discriminado en el presupuesto
- Terminaste una iteración: mostrás qué quedó y esperás el visto bueno

## Arrancá

1. Decidí opción A o B, y verificá que el proyecto arranca
2. Leé los cuatro archivos de la lista de arriba
3. Escribí en `docs/PLAN.md` las cinco iteraciones con lo que vas a hacer en cada una
4. Mostrame ese plan
5. Con el visto bueno, empezá por Clientes y no pares hasta que `pnpm verify`
   pase y la pantalla se use de verdad
