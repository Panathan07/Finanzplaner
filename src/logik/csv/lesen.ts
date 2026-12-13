/** CSV lesen: Kodierung, Tabelle zerlegen, Datum, Betrag, Rhythmus und Farbe */
import {
  FALLBACK, type BuchungsTyp, type Einheit, type EndeArt, type Kategorie, type Zeitpunkt,
} from '../../daten/modelle'
import type { Cent } from '../geld'

/** Excel speichert je nach Option als UTF-8 oder Windows-Zeichensatz; BOM wird entfernt. */
export function textAusBytes(bytes: Uint8Array): string {
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  } catch {
    text = new TextDecoder('windows-1252').decode(bytes)
  }
  return text.startsWith('﻿') ? text.slice(1) : text
}

// MARK: - Hilfsfunktionen

/** Wie Swifts trimmingCharacters(in: .whitespaces) – Zeilenumbrüche bleiben */
export function trimmen(s: string): string {
  return s.replace(/^[^\S\r\n]+|[^\S\r\n]+$/g, '')
}

export function istLeereZeile(zeile: string[]): boolean {
  return zeile.every((f) => trimmen(f) === '')
}

/** Ganze Zahl wie Swifts Int(String) – sonst null */
export function ganzzahl(text: string): number | null {
  return /^[+-]?\d+$/.test(text) ? Number(text) : null
}

/** Erkennt, ob die Datei Semikolon, Tab oder Komma als Trenner benutzt (Gleichstand: Reihenfolge). */
export function trennerErkennen(text: string): string {
  const ende = text.search(/[\r\n]/)
  const ersteZeile = ende < 0 ? text : text.slice(0, ende)
  let bester = ';', anzahl = -1
  for (const k of [';', '\t', ',']) {
    const n = ersteZeile.split(k).length - 1
    if (n > anzahl) { bester = k; anzahl = n }
  }
  return bester
}

/** Zerlegt CSV-Text in Zeilen und Felder (inkl. Felder in Anführungszeichen). CRLF zählt als ein Umbruch. */
export function zerlegen(text: string, trenner: string): string[][] {
  const zeilen: string[][] = []
  let zeile: string[] = []
  let feld = ''
  let inAnfuehrung = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inAnfuehrung) {
      if (c === '"') {
        if (text[i + 1] === '"') { feld += '"'; i++ } else inAnfuehrung = false
      } else if (c === '\r' && text[i + 1] === '\n') {
        feld += '\r\n'; i++
      } else {
        feld += c
      }
    } else if (c === '"') {
      inAnfuehrung = true
    } else if (c === trenner) {
      zeile.push(feld); feld = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      zeile.push(feld); zeilen.push(zeile)
      feld = ''; zeile = []
    } else {
      feld += c
    }
  }
  if (feld !== '' || zeile.length > 0) {
    zeile.push(feld); zeilen.push(zeile)
  }
  return zeilen
}

/** CSV-Text → Zeilen und Felder (Trenner wird erkannt, BOM entfernt) – auch für den Bank-Import */
export function tabelleAusText(text: string): string[][] {
  const sauber = text.startsWith('\uFEFF') ? text.slice(1) : text
  return zerlegen(sauber, trennerErkennen(sauber))
}

function datumAus(jahr: number, monat: number, tag: number): Zeitpunkt | null {
  if (monat < 1 || monat > 12 || tag < 1) return null
  const d = new Date(jahr, monat - 1, tag)
  d.setFullYear(jahr) // Jahre < 100 nicht als 19xx deuten
  if (d.getFullYear() !== jahr || d.getMonth() !== monat - 1 || d.getDate() !== tag) return null
  return d.getTime()
}

/** Zweistelliges Jahr wie ICU: Fenster von 80 Jahren vor bis 20 Jahre nach heute */
function jahrAusZweiStellen(yy: number, jetzt: Zeitpunkt): number {
  const basis = new Date(jetzt).getFullYear() - 80
  let j = basis - (basis % 100) + yy
  if (j < basis) j += 100
  return j
}

/**
 * Liest „03.12.2026“, „3.12.2026“, „03.12.26“, „2026-12-03“, „03/12/2026“ – auch mit Uhrzeit dahinter.
 * Ungültige Tage (31.11.) und Jahre vor 1900 → null. Ergebnis: Tagesanfang in Ortszeit.
 */
export function datumLesen(text: string, jetzt: Zeitpunkt = Date.now()): Zeitpunkt | null {
  const nurDatum = text.split(' ').filter((s) => s !== '')[0] ?? text
  let m: RegExpExecArray | null
  let j: number, mo: number, t: number
  if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})$/.exec(nurDatum))) {
    t = Number(m[1]); mo = Number(m[2])
    j = m[3].length === 2 ? jahrAusZweiStellen(Number(m[3]), jetzt) : Number(m[3])
  } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(nurDatum))) {
    j = Number(m[1]); mo = Number(m[2]); t = Number(m[3])
  } else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(nurDatum))) {
    t = Number(m[1]); mo = Number(m[2]); j = Number(m[3])
  } else {
    return null
  }
  if (j < 1900) return null
  return datumAus(j, mo, t)
}

const monatsnamen = ['januar', 'februar', 'märz', 'april', 'mai', 'juni', 'juli', 'august',
  'september', 'oktober', 'november', 'dezember']

/** „dez“, „dez.“, „dezember“, „mrz“ … → 1–12 */
function monatAusName(wort: string): number | null {
  const w = wort.toLowerCase().replace(/\.$/, '')
  if (w === 'mrz' || w === 'maerz') return 3
  if (w.length < 3) return null
  const i = monatsnamen.findIndex((n) => n.startsWith(w))
  return i < 0 ? null : i + 1
}

/** Versteht „2026-12“, „12.2026“, „12/2026“, „01.12.2026“, „Dez 26“, „Dezember 2026“ … */
function monatLesen(text: string): { jahr: number; monat: number } | null {
  const t = trimmen(text)
  const gueltig = (jahr: number, monat: number) => {
    const j = jahr < 100 ? 2000 + jahr : jahr
    return monat >= 1 && monat <= 12 && j >= 1900 ? { jahr: j, monat } : null
  }
  const zahlen = () => t.split(/\D+/).filter((s) => s !== '').map(Number)

  if (/^\d{4}-\d{1,2}(-\d{1,2})?$/.test(t)) { const z = zahlen(); return gueltig(z[0], z[1]) }
  if (/^\d{1,2}[./]\d{4}$/.test(t)) { const z = zahlen(); return gueltig(z[1], z[0]) }
  if (/^\d{1,2}\.\d{1,2}\.\d{2,4}$/.test(t)) { const z = zahlen(); return gueltig(z[2], z[1]) }

  const m = /^([A-Za-zÄÖÜäöüß]+\.?)\s+(\d{2}|\d{4})$/.exec(t)
  if (m) {
    const monat = monatAusName(m[1])
    if (monat !== null) return gueltig(Number(m[2]), monat)
  }
  return null
}

/** Setzt das Datum aus Monat („2026-12“) und Tag („3“) zusammen. 31. November → null. */
export function datumAusMonatUndTag(monatText: string, tagText: string): Zeitpunkt | null {
  const jm = monatLesen(monatText)
  const tag = ganzzahl(tagText.replace(/^[. ]+|[. ]+$/g, ''))
  if (!jm || tag === null) return null
  return datumAus(jm.jahr, jm.monat, tag)
}

/**
 * Versteht „12,50“, „12.50“, „1.234,56“, „1,234.56“, „-12,50 €“, „€ 1.000“, „+5“, „−5“ (Unicode-Minus) …
 * Ergebnis in Cent (auf ganze Cent gerundet), ungültig → null. Achtung: „1.234“ = 1234 € (Tausenderpunkt).
 */
export function betragLesen(text: string): Cent | null {
  let t = text
  for (const weg of ['€', 'EUR', ' ', ' ', ' ', '+']) t = t.split(weg).join('')
  t = t.split('−').join('-')
  if (t === '') return null

  const hatKomma = t.includes(','), hatPunkt = t.includes('.')
  if (hatKomma && hatPunkt) {
    // Das zuletzt vorkommende Zeichen ist das Dezimaltrennzeichen
    if (t.lastIndexOf(',') > t.lastIndexOf('.')) t = t.replace(/\./g, '').replace(/,/g, '.')
    else t = t.replace(/,/g, '')
  } else if (hatKomma) {
    t = t.replace(/,/g, '.')
  } else if (hatPunkt && /^-?\d{1,3}(\.\d{3})+$/.test(t)) {
    t = t.replace(/\./g, '') // „1.234“ = Tausenderpunkt
  }

  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t)
  if (!m) return null
  const nachkomma = (m[3] ?? '').padEnd(3, '0')
  let cent = Number(m[2]) * 100 + Number(nachkomma.slice(0, 2))
  if (Number(nachkomma[2]) >= 5) cent += 1 // kaufmännisch runden
  if (!Number.isSafeInteger(cent)) return null
  return m[1] === '-' && cent !== 0 ? -cent : cent
}

export function typLesen(text: string): BuchungsTyp | null {
  const t = text.toLowerCase()
  if (t.startsWith('ein') || t.startsWith('inc') || t === '+') return 'Einnahme'
  if (t.startsWith('aus') || t.startsWith('exp') || t === '-') return 'Ausgabe'
  return null
}

export function istJa(text: string): boolean {
  return ['ja', 'j', 'x', 'yes', 'y', 'true', 'wahr', '1'].includes(text.toLowerCase())
}

/** UUID wie Swifts UUID(uuidString:) – normalisiert auf Großbuchstaben, sonst null */
export function uuidLesen(text: string): string | null {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text) ? text.toUpperCase() : null
}

/** Versteht „Monatlich“, „Alle 2 Wochen“, „14-tägig“, „quartalsweise“, „Alle 10 Tage“ … */
export function rhythmusLesen(text: string): [number, Einheit] | null {
  const t = trimmen(text.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue'))
  if (t === '') return null

  const feste: [string, [number, Einheit]][] = [
    ['taeglich', [1, 'tage']], ['jeden tag', [1, 'tage']],
    ['alle 2 wochen', [2, 'wochen']], ['zweiwoechentlich', [2, 'wochen']], ['14-taegig', [2, 'wochen']], ['14 taegig', [2, 'wochen']],
    ['woechentlich', [1, 'wochen']], ['jede woche', [1, 'wochen']],
    ['monatlich', [1, 'monate']], ['jeden monat', [1, 'monate']],
    ['vierteljaehrlich', [3, 'monate']], ['quartalsweise', [3, 'monate']], ['quartal', [3, 'monate']],
    ['halbjaehrlich', [6, 'monate']],
    ['jaehrlich', [1, 'jahre']], ['jedes jahr', [1, 'jahre']],
  ]
  const treffer = feste.find(([w]) => t === w)
  if (treffer) return treffer[1]

  // „Alle 10 Tage“, „alle 3 Monate“ …
  const woerter = t.split(' ').filter((w) => w !== '')
  const i = woerter.findIndex((w) => ganzzahl(w) !== null)
  if (i >= 0) {
    const n = ganzzahl(woerter[i])!
    if (n >= 1 && i + 1 < woerter.length) {
      const e = woerter[i + 1]
      if (e.startsWith('tag')) return [n, 'tage']
      if (e.startsWith('woche')) return [n, 'wochen']
      if (e.startsWith('monat')) return [n, 'monate']
      if (e.startsWith('jahr')) return [n, 'jahre']
    }
  }
  // zuletzt: enthält eines der festen Wörter (z. B. „Monatlich am 1.“)
  return feste.find(([w]) => t.includes(w))?.[1] ?? null
}

export function endeArtLesen(text: string): EndeArt | null {
  const t = text.toLowerCase()
  if (t === '') return null
  if (t.startsWith('nie') || t === '-') return 'nie'
  if (t.includes('datum')) return 'datum'
  if (t.includes('anzahl') || t.includes('nach')) return 'anzahl'
  return null
}

/** Vorgefertigte Farben (wie Farbpalette in Swift) als „#RRGGBB“ */
const palette: [number, number, number][] = [
  [0.00, 0.48, 1.00], [0.20, 0.78, 0.35], [1.00, 0.58, 0.00], [0.69, 0.32, 0.87],
  [1.00, 0.18, 0.33], [0.19, 0.69, 0.78], [0.35, 0.34, 0.84], [1.00, 0.23, 0.19],
  [0.00, 0.78, 0.75], [1.00, 0.80, 0.00], [0.64, 0.52, 0.37], [0.56, 0.56, 0.58],
]
const hexTeil = (x: number) => Math.round(Math.min(Math.max(x, 0), 1) * 255).toString(16).toUpperCase().padStart(2, '0')
export const farbpalette: string[] = palette.map(([r, g, b]) => '#' + hexTeil(r) + hexTeil(g) + hexTeil(b))
export const GRAU = farbpalette[11]

/** Liest „#007AFF“, „007aff“ oder „#07F“ → „#007AFF“, sonst null */
export function farbeLesen(text: string): string | null {
  let t = trimmen(text).toUpperCase()
  if (t.startsWith('#')) t = t.slice(1)
  if (t.length === 3) t = [...t].map((c) => c + c).join('')
  return /^[0-9A-F]{6}$/.test(t) ? '#' + t : null
}

/** Standard-Kategorien der App (nur Name und Typ – für die Zuordnung beim Import) */
export const standardKategorien: Pick<Kategorie, 'name' | 'typ'>[] = [
  ...['Miete', 'Lebensmittel', 'Transport', 'Freizeit', 'Abos', 'Versicherung', 'Kleidung', 'Gesundheit', FALLBACK]
    .map((name) => ({ name, typ: 'Ausgabe' as const })),
  ...['Gehalt', 'Nebenjob', 'Geschenk', 'Erstattung', FALLBACK].map((name) => ({ name, typ: 'Einnahme' as const })),
]

export type Zuordnung = (roh: string, typ: BuchungsTyp, notiz: string) => [string, string]

/** Unbekannte Kategorien landen unter „Sonstiges“, der Name bleibt in der Notiz erhalten. */
export function zuordnung(bekannt: Pick<Kategorie, 'name' | 'typ'>[]): Zuordnung {
  return (roh, typ, notiz) => {
    const treffer = bekannt.find((k) => k.typ === typ && k.name.toLowerCase() === roh.toLowerCase())
    if (treffer) return [treffer.name, notiz]
    if (roh === '') return [FALLBACK, notiz]
    return [FALLBACK, notiz === '' ? `Kategorie: ${roh}` : `Kategorie: ${roh} – ${notiz}`]
  }
}
