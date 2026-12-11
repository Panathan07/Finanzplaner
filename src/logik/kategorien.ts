/**
 * Kategorien-Hilfen – entspricht KategorienSpeicher.swift (Standardliste, Farbpalette,
 * Auffang-Kategorie, Import, Verschieben) und KategorieVorschlag.anlegen (freie Farbe).
 *
 * Alles reine Funktionen: Listen werden nie verändert, sondern neu zurückgegeben.
 * Reihenfolge der Gesamtliste wie in Swift: erst alle Ausgaben, dann alle Einnahmen.
 */
import { FALLBACK, neueKennung, type BuchungsTyp, type Kategorie } from '../daten/modelle'

/** Typ-Reihenfolge wie `BuchungsTyp.allCases` in Swift */
const ALLE_TYPEN: BuchungsTyp[] = ['Einnahme', 'Ausgabe']

/** sRGB 0…1 → „#RRGGBB“ (wie `KategorieDef.hex`) */
function hex(r: number, g: number, b: number): string {
  const teil = (x: number) =>
    Math.round(Math.min(Math.max(x, 0), 1) * 255)
      .toString(16)
      .toUpperCase()
      .padStart(2, '0')
  return '#' + teil(r) + teil(g) + teil(b)
}

/** „#007AFF“, „007AFF“ oder „#07F“ → sRGB 0…1 (wie `KategorieDef.farbe(hex:)`) */
export function farbeAusHex(text: string): [number, number, number] | null {
  let t = text.trim().toUpperCase()
  if (t.startsWith('#')) t = t.slice(1)
  if (t.length === 3) t = [...t].map((c) => c + c).join('')
  if (!/^[0-9A-F]{6}$/.test(t)) return null
  const wert = parseInt(t, 16)
  return [((wert >> 16) & 0xff) / 255, ((wert >> 8) & 0xff) / 255, (wert & 0xff) / 255]
}

/** Vorgefertigte Farben (ungefähr die Apple-Systemfarben), wie `Farbpalette` */
export const FARBEN = {
  blau: hex(0.0, 0.48, 1.0),
  gruen: hex(0.2, 0.78, 0.35),
  orange: hex(1.0, 0.58, 0.0),
  lila: hex(0.69, 0.32, 0.87),
  pink: hex(1.0, 0.18, 0.33),
  tuerkis: hex(0.19, 0.69, 0.78),
  indigo: hex(0.35, 0.34, 0.84),
  rot: hex(1.0, 0.23, 0.19),
  mint: hex(0.0, 0.78, 0.75),
  gelb: hex(1.0, 0.8, 0.0),
  braun: hex(0.64, 0.52, 0.37),
  grau: hex(0.56, 0.56, 0.58),
} as const

/** Reihenfolge wie `Farbpalette.alle` */
export const FARBPALETTE: string[] = [
  FARBEN.blau, FARBEN.gruen, FARBEN.orange, FARBEN.lila, FARBEN.pink, FARBEN.tuerkis,
  FARBEN.indigo, FARBEN.rot, FARBEN.mint, FARBEN.gelb, FARBEN.braun, FARBEN.grau,
]

/** Symbol der Auffang-Kategorie (SF: „ellipsis.circle“) */
export const FALLBACK_SYMBOL = 'circle-ellipsis'

function kat(name: string, typ: BuchungsTyp, symbol: string, farbe: string): Kategorie {
  return { id: neueKennung(), name, typ, symbol, farbe }
}

/** Standard-Kategorien wie `KategorienSpeicher.standard` (Lucide-Symbole, neue IDs) */
export function standardKategorien(): Kategorie[] {
  return [
    kat('Miete', 'Ausgabe', 'house', FARBEN.blau),
    kat('Lebensmittel', 'Ausgabe', 'shopping-cart', FARBEN.gruen),
    kat('Transport', 'Ausgabe', 'car', FARBEN.orange),
    kat('Freizeit', 'Ausgabe', 'gamepad-2', FARBEN.lila),
    kat('Abos', 'Ausgabe', 'repeat', FARBEN.pink),
    kat('Versicherung', 'Ausgabe', 'shield', FARBEN.tuerkis),
    kat('Kleidung', 'Ausgabe', 'shirt', FARBEN.indigo),
    kat('Gesundheit', 'Ausgabe', 'briefcase-medical', FARBEN.rot),
    kat(FALLBACK, 'Ausgabe', FALLBACK_SYMBOL, FARBEN.grau),
    kat('Gehalt', 'Einnahme', 'banknote', FARBEN.gruen),
    kat('Nebenjob', 'Einnahme', 'briefcase', FARBEN.mint),
    kat('Geschenk', 'Einnahme', 'gift', FARBEN.pink),
    kat('Erstattung', 'Einnahme', 'undo-2', FARBEN.tuerkis),
    kat(FALLBACK, 'Einnahme', FALLBACK_SYMBOL, FARBEN.grau),
  ]
}

/** Kategorien eines Typs (in gespeicherter Reihenfolge) */
export function listeFuer(alle: Kategorie[], typ: BuchungsTyp): Kategorie[] {
  return alle.filter((k) => k.typ === typ)
}

/** Ausgaben zuerst, dann Einnahmen */
function geordnet(alle: Kategorie[]): Kategorie[] {
  return [...listeFuer(alle, 'Ausgabe'), ...listeFuer(alle, 'Einnahme')]
}

/** Hängt „Sonstiges“ für jeden Typ an, dem es fehlt (wie `fallbackSicherstellen`) */
export function fallbackSicherstellen(liste: Kategorie[]): Kategorie[] {
  const ergebnis = [...liste]
  for (const typ of ALLE_TYPEN) {
    if (!ergebnis.some((k) => k.name === FALLBACK && k.typ === typ)) {
      ergebnis.push(kat(FALLBACK, typ, FALLBACK_SYMBOL, FARBEN.grau))
    }
  }
  return ergebnis
}

/**
 * Übernimmt Kategorien aus einer Import-Datei (wie `importieren`).
 * - ersetzen: alle bisherigen werden ersetzt (neu = Anzahl der Datei, geaendert = 0)
 * - sonst: neue kommen hinzu, gleichnamige (gleicher Typ, Groß-/Kleinschreibung egal)
 *   bekommen Symbol und Farbe aus der Datei
 */
export function kategorienImportieren(
  alle: Kategorie[],
  neue: Kategorie[],
  ersetzen: boolean,
): { liste: Kategorie[]; neu: number; geaendert: number } {
  if (ersetzen) {
    return { liste: fallbackSicherstellen(geordnet(neue.map((k) => ({ ...k })))), neu: neue.length, geaendert: 0 }
  }
  const liste = alle.map((k) => ({ ...k }))
  let neu = 0
  let geaendert = 0
  for (const k of neue) {
    const i = liste.findIndex((a) => a.typ === k.typ && a.name.toLowerCase() === k.name.toLowerCase())
    if (i >= 0) {
      liste[i] = { ...liste[i], symbol: k.symbol, farbe: k.farbe }
      geaendert++
    } else {
      liste.push({ ...k })
      neu++
    }
  }
  return { liste: geordnet(liste), neu, geaendert }
}

/**
 * Eine Position nach oben (-1) oder unten (+1) innerhalb des eigenen Typs.
 * Unbekannte ID oder Rand erreicht → Liste unverändert.
 */
export function verschieben(alle: Kategorie[], id: string, schritt: number): Kategorie[] {
  const k = alle.find((x) => x.id === id)
  if (!k) return alle
  const teil = listeFuer(alle, k.typ)
  const i = teil.findIndex((x) => x.id === id)
  const j = i + schritt
  if (j < 0 || j >= teil.length) return alle
  ;[teil[i], teil[j]] = [teil[j], teil[i]]
  const ausgaben = k.typ === 'Ausgabe' ? teil : listeFuer(alle, 'Ausgabe')
  const einnahmen = k.typ === 'Einnahme' ? teil : listeFuer(alle, 'Einnahme')
  return [...ausgaben, ...einnahmen]
}

/**
 * Erste Palettenfarbe, die noch keine der Kategorien hat (Abstand wie in Swift: Summe der
 * RGB-Abweichungen < 0,05 gilt als „gleich“). Sind alle vergeben: Palette[Anzahl % 12].
 * Wie `KategorieVorschlag.anlegen` sollte man nur die Kategorien des Typs übergeben –
 * dafür gibt es `typ`.
 */
export function freieFarbe(alle: Kategorie[], typ?: BuchungsTyp): string {
  const liste = typ ? listeFuer(alle, typ) : alle
  const benutzt = liste.map((k) => farbeAusHex(k.farbe)).filter((f): f is [number, number, number] => f !== null)
  const frei = FARBPALETTE.find((p) => {
    const f = farbeAusHex(p)!
    return !benutzt.some((b) => Math.abs(b[0] - f[0]) + Math.abs(b[1] - f[1]) + Math.abs(b[2] - f[2]) < 0.05)
  })
  return frei ?? FARBPALETTE[liste.length % FARBPALETTE.length]
}

/** Neue Kategorie mit freier Farbe des Typs (wie `KategorieVorschlag.anlegen`, ohne zu speichern) */
export function kategorieAnlegen(alle: Kategorie[], name: string, symbol: string, typ: BuchungsTyp): Kategorie[] {
  return [...alle, kat(name, typ, symbol, freieFarbe(alle, typ))]
}
