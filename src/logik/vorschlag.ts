/**
 * Kategorie-Vorschlag – Port von KategorieVorschlag.swift.
 *
 * Schlägt anhand der Bezeichnung einer Buchung die passende Kategorie vor. Reihenfolge:
 * 1. Frühere Buchungen mit gleicher/ähnlicher Bezeichnung (lernt aus dem eigenen Verhalten)
 * 2. Name einer vorhandenen Kategorie steckt in der Bezeichnung („Miete Dezember“ → Miete)
 * 3. Stichwort-Liste (Händler, typische Begriffe) → vorhandene Kategorie
 *    oder – wenn es keine passende gibt – Vorschlag, eine neue anzulegen
 * 4. Nichts bekannt → das aussagekräftigste Wort der Bezeichnung als neue Kategorie
 *
 * Reine Funktionen: Kategorien, Verlauf und abgelehnte Vorschläge werden übergeben.
 */
export { type Grund, type Ergebnis, normalisiert, woerterVon } from './vorschlag/hilfen'
export {
  ABGELEHNT_SCHLUESSEL, ablehnungsSchluessel, ablehnen, abgelehntAlsListe, type Verlauf, verlaufAus,
} from './vorschlag/verlauf'
export { passt, FUELLWOERTER, type Thema, themaPasstZu, THEMEN } from './vorschlag/themen'
export { symbolFuer } from './vorschlag/symbole'
export { vorschlagen } from './vorschlag/vorschlagen'
