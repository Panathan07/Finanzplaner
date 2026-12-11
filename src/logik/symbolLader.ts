/**
 * Lädt die Symboltabelle (eine Datei mit allen Lucide-Symbolen) einmal und merkt sie sich.
 * Die App wartet beim Start darauf, danach ist sie überall sofort (synchron) verfügbar.
 */
type Tabelle = typeof import('./symbolTabelle')

let daten: Tabelle | null = null
let versprechen: Promise<Tabelle> | null = null
const zuhoerer = new Set<() => void>()

export function symboleLaden(): Promise<Tabelle> {
  versprechen ??= import('./symbolTabelle').then((m) => {
    daten = m
    for (const z of zuhoerer) z()
    return m
  })
  versprechen.catch(() => { versprechen = null })
  return versprechen
}

/** Tabelle, falls schon geladen */
export function symbolDaten(): Tabelle | null {
  return daten
}

export function symboleBeobachten(z: () => void): () => void {
  zuhoerer.add(z)
  return () => zuhoerer.delete(z)
}
