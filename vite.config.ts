import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Content-Security-Policy (nur im Build – der Entwicklungsserver braucht Inline-Skripte):
 * nur eigene Skripte, Verbindungen nur zur eigenen Seite und zur GitHub-API (Synchronisierung).
 * Schützt davor, dass eingeschleuster Code Daten oder den Sync-Token an fremde Server schickt.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' https://api.github.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

function sicherheitsRegeln(): Plugin {
  return {
    name: 'finanzplaner-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

// Auf GitHub Pages liegt die App unter /<repo-name>/ – die GitHub Action setzt BASE_PATH
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  // Die Symboltabelle (alle Lucide-Symbole in einer Datei) ist absichtlich groß
  build: { chunkSizeWarningLimit: 1000 },
  // Stand der Version (in den Einstellungen sichtbar – zeigt, ob das Update angekommen ist)
  define: { __STAND__: JSON.stringify(new Date().toLocaleString('de-DE', { timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'short' })) },
  base,
  plugins: [
    react(),
    sicherheitsRegeln(),
    VitePWA({
      registerType: 'prompt',           // neue Version → Hinweis „Update verfügbar“
      includeAssets: ['favicon.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Finanzplaner',
        short_name: 'Finanzplaner',
        description: 'Einnahmen und Ausgaben im Blick',
        lang: 'de',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f2f2f7',
        theme_color: '#f2f2f7',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
      },
    }),
  ],
})
