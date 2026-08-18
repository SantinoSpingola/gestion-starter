import { fileURLToPath } from 'node:url'
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  reactStrictMode: true,
  /**
   * El build escribe en `.next-build`, no en `.next`.
   *
   * `next build` reemplaza los chunks de `.next/server` mientras el servidor de
   * desarrollo los tiene cargados, y el servidor pasa a fallar con
   * `Cannot find module './633.js'` — un error que no se parece en nada a su
   * causa. Separar los directorios hace imposible el choque.
   */
  distDir: process.env.NEXT_DIST_DIR ?? '.next',
  // Hay un package-lock.json suelto en el home del usuario y Next elige ése como
  // raíz. Fijarla evita que el trazado de archivos recorra medio disco.
  outputFileTracingRoot: fileURLToPath(new URL('.', import.meta.url)),
  typedRoutes: false,
  // PGlite trae binarios WASM que no deben pasar por el bundler del servidor.
  serverExternalPackages: ['@electric-sql/pglite', 'postgres'],
  /**
   * Barriles que hay que desarmar.
   *
   * `lucide-react` exporta ~1.500 iconos desde un solo índice. Sin esto, cada
   * pantalla que importa un icono arrastra el paquete entero al grafo de
   * módulos, y en desarrollo eso se paga en cada navegación: es la diferencia
   * entre compilar 2.000 módulos y compilar 200.
   */
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts'],
  },
  eslint: {
    // El lint corre como compuerta propia (`pnpm lint`), con las reglas de
    // boundaries. Correrlo otra vez dentro del build duplica ~40s por nada.
    ignoreDuringBuilds: true,
  },
}

export default nextConfig
