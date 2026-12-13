/**
 * Anwendungsfälle für Depot und Konten: reine Funktionen, die je EINEN Änderungssatz liefern.
 */
import type { Aenderung, Bestand } from '../daten/modelle'
import { umwandeln } from '../logik/konten'

/** Wertpapier mit allen eingetragenen Werten löschen (Buchungen behalten ihren Verweis) */
export function wertpapierLoeschen(bestand: Pick<Bestand, 'wertpapiere' | 'bewertungen'>, kennung: string): Aenderung {
  const bew = bestand.bewertungen ?? []
  return {
    wertpapiere: (bestand.wertpapiere ?? []).filter((w) => w.kennung !== kennung),
    ...(bew.some((b) => b.wertpapier === kennung) ? { bewertungen: bew.filter((b) => b.wertpapier !== kennung) } : {}),
  }
}

/** Ausgaben einer Kategorie in Umbuchungen auf ein Konto umwandeln (Buchungen und Daueraufträge) */
export function kategorieUmwandeln(bestand: Pick<Bestand, 'buchungen' | 'auftraege'>, kategorie: string, nach: string): Aenderung {
  return { sichern: umwandeln(bestand, kategorie, nach) }
}
