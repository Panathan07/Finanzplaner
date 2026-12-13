/** Kategorie-Vorschlag: Ergebnis-Typen und Textnormalisierung */



export type Grund = 'verlauf' | 'bezeichnung'

export type Ergebnis =
  /** Eine vorhandene Kategorie passt */
  | { art: 'vorhanden'; name: string; grund: Grund }
  /** Nur eine neue Kategorie würde passen (Symbol: Lucide-Name, Farbe: noch freie Palettenfarbe) */
  | { art: 'neu'; name: string; symbol: string; farbe: string }

// MARK: - Hilfen

/**
 * Kleinbuchstaben, ohne Akzente, ä→a, ß→ss, ae/oe/ue → a/o/u, außen ohne Leerzeichen
 * (wie Swift `folding([.caseInsensitive, .diacriticInsensitive])` + Ersetzungen).
 */
export function normalisiert(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ø/g, 'o') // Foundation faltet „ø“ diakritik-unabhängig zu „o“ (NFD zerlegt es nicht)
    .replace(/ß/g, 'ss')
    .replace(/ae/g, 'a')
    .replace(/oe/g, 'o')
    .replace(/ue/g, 'u')
    .replace(/^[ \t  -​　]+|[ \t  -​　]+$/g, '')
}

/** Zeichenanzahl wie Swift `String.count` (näherungsweise: Unicode-Codepoints) */
export function laenge(s: string): number {
  return Array.from(s).length
}

/** Wörter der (normalisierten) Bezeichnung: getrennt an allem außer Buchstaben, Ziffern und „&“ */
export function woerterVon(text: string): string[] {
  return text.split(/[^\p{L}\p{N}&]+/u).filter((w) => w !== '')
}

