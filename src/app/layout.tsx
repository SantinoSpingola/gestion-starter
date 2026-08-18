import type { Metadata, Viewport } from 'next'
import { GeistMono } from 'geist/font/mono'
import { GeistSans } from 'geist/font/sans'
import { ThemeProvider } from 'next-themes'
import { Toaster } from 'sonner'
import '@/styles/globals.css'
import { APP } from '@/core/config/app'

export const metadata: Metadata = {
  title: { default: APP.name, template: `%s · ${APP.name}` },
  description: 'Sistema comercial para creadores de contenido que venden infoproductos con un equipo de closers.',
  icons: {
    // La marca como favicon, en el mismo trazo que el logotipo de la app.
    icon: [
      {
        url:
          'data:image/svg+xml,' +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">' +
              '<path d="M12 10.2c2.4-.6 5.2-.4 8-1.7-1.3 2.4-3.4 3.8-5.8 3.6 1.9.9 4 .8 6-.4-2 3.1-5.3 4.5-8.4 3.5" ' +
              'stroke="%236b1626" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
              '<path d="M12 10.2c-2.4-.6-5.2-.4-8-1.7 1.3 2.4 3.4 3.8 5.8 3.6-1.9.9-4 .8-6-.4 2 3.1 5.3 4.5 8.4 3.5" ' +
              'stroke="%236b1626" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>' +
              '<path d="M12 7.2 10.7 9.2h2.6L12 7.2Z" fill="%23b8860b"/></svg>',
          ),
        type: 'image/svg+xml',
      },
    ],
  },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fdfbf9' },
    { media: '(prefers-color-scheme: dark)', color: '#1c1c1e' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-AR" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        {/* `disableTransitionOnChange` evita el barrido de color al alternar tema. */}
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster
            position="bottom-right"
            duration={3000}
            toastOptions={{
              classNames: {
                toast:
                  'rounded-[var(--radius-md)] border border-border bg-surface-raised text-fg shadow-popover text-sm',
                description: 'text-fg-muted',
              },
            }}
          />
        </ThemeProvider>
      </body>
    </html>
  )
}
