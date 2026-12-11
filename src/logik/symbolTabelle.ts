/**
 * Alle Lucide-Symbole in EINER Datei (statt ~2 500 einzeln nachgeladener Dateien).
 *
 * Wird beim App-Start einmal geladen (siehe `symbole.ts › symboleLaden`) und vom Service Worker
 * offline gespeichert – so erscheinen die Symbole sofort, auch ohne Netz in der Home-Bildschirm-App.
 */
import type { LucideIcon } from 'lucide-react'

const dateien = import.meta.glob<LucideIcon>(
  ['/node_modules/lucide-react/dist/esm/icons/*.mjs', '!/node_modules/lucide-react/dist/esm/icons/index.mjs'],
  { eager: true, import: 'default' },
)

/** Symbol nach Lucide-Name (kebab-case), inklusive alter Namen/Aliase wie „home“ */
export const tabelle: Record<string, LucideIcon> = {}
for (const [pfad, komponente] of Object.entries(dateien)) {
  if (komponente) tabelle[pfad.slice(pfad.lastIndexOf('/') + 1, -'.mjs'.length)] = komponente
}

function alsPascal(name: string): string {
  return name.split('-').map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join('')
}

/**
 * Jeder Name genau einmal, ohne Aliase: Aliase zeigen auf dieselbe Komponente wie das Original
 * („home“ → „house“). Bevorzugt wird der Name, der zum Anzeigenamen der Komponente passt.
 */
export const ohneAliase: string[] = (() => {
  const gruppen = new Map<LucideIcon, string[]>()
  for (const [name, k] of Object.entries(tabelle)) {
    const g = gruppen.get(k)
    if (g) g.push(name)
    else gruppen.set(k, [name])
  }
  return [...gruppen].map(([k, namen]) => {
    const anzeige = (k as { displayName?: string }).displayName
    return namen.find((n) => alsPascal(n) === anzeige) ?? namen.sort((a, b) => b.length - a.length)[0]
  }).sort()
})()
