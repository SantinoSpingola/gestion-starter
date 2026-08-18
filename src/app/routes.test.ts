import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Ningún enlace interno apunta a una pantalla que no existe.
 *
 * Ya cometí este error tres veces —Configuración, las etapas del pipeline y el
 * alta de producto—, y siempre lo descubrió alguien usando el sistema, no yo.
 * Un enlace roto es exactamente lo que el prompt prohíbe: "cero enlaces rotos,
 * cero botones sin handler".
 *
 * Este test recorre el código, junta todos los `href` internos y verifica que
 * cada uno resuelva contra el árbol de rutas real. Es la clase de comprobación
 * que una máquina hace mejor que la disciplina.
 */

const APP_DIR = join(process.cwd(), 'src', 'app')
const SOURCE_DIRS = [join(process.cwd(), 'src')]

/** Rutas que existen fuera de `app/` o que sirve otra cosa. */
const EXTERNAL_ROUTES = new Set(['/login', '/'])

function walk(dir: string, onFile: (path: string) => void): void {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      if (entry === 'node_modules' || entry === '.next') continue
      walk(full, onFile)
    } else onFile(full)
  }
}

/** Convierte la ruta de un `page.tsx` en su URL, con los segmentos dinámicos marcados. */
function routeOf(pagePath: string): string {
  const parts = relative(APP_DIR, pagePath).split(sep).slice(0, -1)

  const segments = parts
    // Los grupos `(app)` y `(auth)` no aparecen en la URL.
    .filter((part) => !part.startsWith('(') || !part.endsWith(')'))
    .map((part) => (part.startsWith('[') ? ':param' : part))

  return `/${segments.join('/')}`.replace(/\/+$/, '') || '/'
}

function collectRoutes(): Set<string> {
  const routes = new Set(EXTERNAL_ROUTES)
  walk(APP_DIR, (file) => {
    if (file.endsWith(`${sep}page.tsx`)) routes.add(routeOf(file))
  })
  return routes
}

/** `href="/algo"` y `href={`/algo/${x}`}`, sólo internos. */
const HREF = /href=(?:"(\/[^"]*)"|\{`(\/[^`]*)`\})/g

/** Cuántos `.tsx` llegó a leer el recolector. */
let revisados = 0

function collectLinks(): { href: string; file: string }[] {
  const links: { href: string; file: string }[] = []

  for (const dir of SOURCE_DIRS) {
    walk(dir, (file) => {
      if (!file.endsWith('.tsx')) return

      revisados += 1
      const source = readFileSync(file, 'utf8')
      for (const match of source.matchAll(HREF)) {
        const raw = match[1] ?? match[2]
        if (raw) links.push({ href: raw, file: relative(process.cwd(), file) })
      }
    })
  }

  return links
}

/** Normaliza una URL concreta a su patrón de ruta. */
function normalize(href: string): string {
  const path = href.split('?')[0]?.split('#')[0] ?? '/'

  return (
    path
      .split('/')
      // Una interpolación o un id concreto ocupan el lugar de un `[param]`.
      .map((segment) => (segment.includes('${') || /^[0-9a-f-]{8,}$/i.test(segment) ? ':param' : segment))
      .join('/')
      .replace(/\/+$/, '') || '/'
  )
}

describe('enlaces internos', () => {
  const routes = collectRoutes()
  const links = collectLinks()

  // Sin esto, un recolector roto —un cambio de estructura, un glob que dejó de
  // matchear— haría pasar la prueba de abajo con una lista vacía.
  //
  // Se comprueba que HAYA rutas y que se hayan LEÍDO archivos, no que existan
  // enlaces: un sistema recién arrancado puede no tener ninguno todavía, y esa
  // no es una razón para fallar.
  it('encuentra rutas y archivos para revisar', () => {
    expect(routes.size).toBeGreaterThan(0)
    expect(revisados).toBeGreaterThan(0)
  })

  it('todos apuntan a una pantalla que existe', () => {
    const rotos = links
      .filter((link) => !routes.has(normalize(link.href)))
      .map((link) => `${link.href}  ←  ${link.file}`)

    // El mensaje lista los rotos: sin eso hay que salir a buscarlos a mano.
    expect(rotos, `Enlaces a pantallas inexistentes:\n${rotos.join('\n')}`).toEqual([])
  })
})
