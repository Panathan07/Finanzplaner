/**
 * Hält ein Betragsfeld sauber: nur Ziffern und ein Dezimalkomma, höchstens 2 Nachkommastellen.
 * Eingefügte Beträge wie „1.234,56 €“ oder „12.50“ werden zu „1234,56“ bzw. „12,50“.
 * Port von `Betragseingabe.bereinigen` (Hilfen.swift).
 */
export const MAX_VORKOMMA = 9
export const MAX_NACHKOMMA = 2

export function betragBereinigen(text: string): string {
  // Nur Ziffern und Trennzeichen behalten (Buchstaben, €, Leerzeichen, Minus … fallen weg)
  let t = text.replace(/[^0-9.,]/g, '')

  // Tausenderpunkte erkennen
  const hatKomma = t.includes(','), hatPunkt = t.includes('.')
  if (hatKomma && hatPunkt) {
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) {
      t = t.replace(/\./g, '')                              // 1.234,56
    } else {
      t = t.replace(/,/g, '').replace(/\./g, ',')           // 1,234.56
    }
  } else if (hatPunkt) {
    t = /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t.replace(/\./g, ',')
  }

  // Zusammensetzen: ein Komma, begrenzte Stellen
  let vor = '', nach = '', komma = false
  for (const c of t) {
    if (c === ',') { komma = true; continue }
    if (komma) {
      if (nach.length < MAX_NACHKOMMA) nach += c
    } else if (vor.length < MAX_VORKOMMA) {
      vor += c
    }
  }
  while (vor.length > 1 && vor.startsWith('0')) vor = vor.slice(1)   // 007 → 7
  if (komma && vor === '') vor = '0'                                   // ,5 → 0,5
  return komma ? `${vor},${nach}` : vor
}

/** Cent → Text für das Eingabefeld („12,5“ bleibt „12,50“, ganze Beträge ohne Komma) */
export function betragFuerFeld(cent: number): string {
  const euro = Math.floor(cent / 100), rest = cent % 100
  return rest === 0 ? String(euro) : `${euro},${String(rest).padStart(2, '0')}`
}
