/**
 * Export und Import als CSV (öffnet sich in Excel und LibreOffice Calc).
 * Port von DatenAustausch.swift (+ Beispiel aus ImportBeispielView.swift,
 * Übernahme-Logik aus DatenView.swift / KategorienSpeicher.importieren).
 *
 * Alles hier ist rein (keine Seiteneffekte) – Beträge in Cent, Zeitpunkte in Ortszeit (ms).
 */
import {
  BARGELD,
  FALLBACK,
  GIROKONTO,
  istWiederkehrend,
  UMBUCHUNG,
  neueKennung,
  type Buchung,
  type BuchungsTyp,
  type Dauerauftrag,
  type Einheit,
  type EndeArt,
  type Kategorie,
  type Konto,
  type Zeitpunkt,
} from '../daten/modelle'
import { kontoName } from './konten'
import type { Cent } from './geld'
import { monatsAnfang, plusJahre, plusMonate, tagesAnfang } from './datum'
import { buchungsKennung, termine } from './planer'

// MARK: - Typen

export type ImportArt = 'buchungen' | 'auftraege' | 'kategorien'

export type ImportFehlerArt = 'leer' | 'spaltenFehlen' | 'auftragSpaltenFehlen' | 'kategorieSpaltenFehlen'

const fehlerTexte: Record<ImportFehlerArt, string> = {
  leer: 'Die Datei enthält keine Daten.',
  spaltenFehlen:
    'Benötigte Spalten nicht gefunden: „Monat“ und „Tag“ (oder „Datum“) sowie „Betrag“. Die erste Zeile muss die Spaltennamen enthalten – am besten eine exportierte Datei als Vorlage nehmen.',
  kategorieSpaltenFehlen:
    'Das sieht nicht nach einer Kategorie-Tabelle aus: Benötigt werden die Spalten „Typ“ und „Name“.',
  auftragSpaltenFehlen:
    'Das sieht nicht nach einer Dauerauftrags-Tabelle aus: Benötigt werden die Spalten „Betrag“, „Rhythmus“ und „Erster Termin“. Tipp: Buchungen bitte über „Buchungen importieren“ einlesen.',
}

/** Wie Swifts `ImportFehler` – `message` ist der deutsche Text für die Meldung */
export class ImportFehler extends Error {
  readonly art: ImportFehlerArt
  constructor(art: ImportFehlerArt) {
    super(fehlerTexte[art])
    this.name = 'ImportFehler'
    this.art = art
  }
}

/** Inhalt einer (Gesamt-)Datei – jede Tabelle ist optional */
export interface GesamtErgebnis {
  buchungen: Buchung[]
  kategorien: Kategorie[]
  auftraege: Dauerauftrag[]
  /** Zeilennummern (wie in Excel), die nicht gelesen werden konnten – sortiert */
  fehlerhafteZeilen: number[]
  unbekannteTabellen: number
  istLeer: boolean
}

export interface LeseOptionen {
  /**
   * Bekannte Kategorien (für die Zuordnung: unbekannte → „Sonstiges“, Name in die Notiz).
   * Standard: die Standard-Kategorien der App. Kategorien aus einer Kategorie-Tabelle
   * in derselben Datei zählen zusätzlich als bekannt.
   */
  kategorien?: Pick<Kategorie, 'name' | 'typ'>[]
  /** „Heute“ (für „Eingetragen bis“ ohne Angabe, zweistellige Jahre, Erstellungszeit) */
  jetzt?: Zeitpunkt
  /** Vorhandene Konten – Spalten „Konto“/„Gegenkonto“ enthalten deren Namen */
  konten?: Pick<Konto, 'kennung' | 'name'>[]
}

// MARK: - Spalten

export const spalten = ['Monat', 'Tag', 'Typ', 'Kategorie', 'Bezeichnung', 'Betrag', 'Wiederkehrend', 'Notiz', 'Dauerauftrag-ID', 'Konto', 'Gegenkonto']
export const auftragSpalten = ['Typ', 'Kategorie', 'Bezeichnung', 'Betrag', 'Rhythmus', 'Erster Termin',
  'Endet', 'Enddatum', 'Anzahl', 'Pausiert', 'Eingetragen bis', 'Notiz', 'ID']
export const kategorieSpalten = ['Typ', 'Name', 'Symbol', 'Farbe', 'Position']

// MARK: - Export

const zwei = (x: number) => String(x).padStart(2, '0')

/** 1250 → „12,50“ (wie String(format: "%.2f").replacing(".", ",")) */
function betragText(cent: Cent): string {
  const abs = Math.abs(cent)
  return `${cent < 0 ? '-' : ''}${Math.floor(abs / 100)},${zwei(abs % 100)}`
}

/** Setzt ein Feld in Anführungszeichen, wenn es Trenner, Anführungszeichen oder Zeilenumbrüche enthält. */
function maskieren(feld: string): string {
  if (/[;"\n\r]/.test(feld)) return '"' + feld.replace(/"/g, '""') + '"'
  return feld
}

/**
 * Tabelleninhalt: Semikolon als Trenner, Komma als Dezimalzeichen, BOM vorne, CRLF als Zeilenende
 * (so öffnet ein deutsches Excel die Datei direkt per Doppelklick korrekt).
 * Sortierung: zuerst nach Monat, innerhalb des Monats nach Datum.
 * „Konto“ leer = Girokonto; „Gegenkonto“ gesetzt = Umbuchung zwischen eigenen Konten (Namen, keine Kontonummern).
 */
export function csvText(buchungen: Buchung[], konten: Konto[] = []): string {
  const sortiert = [...buchungen].sort((a, b) => {
    const ma = monatsAnfang(a.datum), mb = monatsAnfang(b.datum)
    if (ma !== mb) return ma - mb
    return a.datum - b.datum
  })
  const zeilen = [spalten.join(';')]
  for (const b of sortiert) {
    const d = new Date(b.datum)
    const felder = [
      `${d.getFullYear()}-${zwei(d.getMonth() + 1)}`,
      String(d.getDate()),
      b.typ,
      b.kategorie,
      b.titel,
      betragText(b.betrag),
      istWiederkehrend(b) ? 'ja' : 'nein',
      b.notiz,
      b.dauerauftragID ?? '',
      b.konto ? kontoName(b.konto, konten) : '',
      b.gegenkonto ? kontoName(b.gegenkonto, konten) : '',
    ]
    zeilen.push(felder.map(maskieren).join(';'))
  }
  return '﻿' + zeilen.join('\r\n') + '\r\n'
}

/** „Finanzplaner_2026-12-11.csv“ */
export function dateiName(heute: Zeitpunkt = Date.now()): string {
  const d = new Date(heute)
  return `Finanzplaner_${d.getFullYear()}-${zwei(d.getMonth() + 1)}-${zwei(d.getDate())}.csv`
}

// MARK: - Datei lesen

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
function trimmen(s: string): string {
  return s.replace(/^[^\S\r\n]+|[^\S\r\n]+$/g, '')
}

function istLeereZeile(zeile: string[]): boolean {
  return zeile.every((f) => trimmen(f) === '')
}

/** Ganze Zahl wie Swifts Int(String) – sonst null */
function ganzzahl(text: string): number | null {
  return /^[+-]?\d+$/.test(text) ? Number(text) : null
}

/** Erkennt, ob die Datei Semikolon, Tab oder Komma als Trenner benutzt (Gleichstand: Reihenfolge). */
function trennerErkennen(text: string): string {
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
function zerlegen(text: string, trenner: string): string[][] {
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
function datumAusMonatUndTag(monatText: string, tagText: string): Zeitpunkt | null {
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

function typLesen(text: string): BuchungsTyp | null {
  const t = text.toLowerCase()
  if (t.startsWith('ein') || t.startsWith('inc') || t === '+') return 'Einnahme'
  if (t.startsWith('aus') || t.startsWith('exp') || t === '-') return 'Ausgabe'
  return null
}

function istJa(text: string): boolean {
  return ['ja', 'j', 'x', 'yes', 'y', 'true', 'wahr', '1'].includes(text.toLowerCase())
}

/** UUID wie Swifts UUID(uuidString:) – normalisiert auf Großbuchstaben, sonst null */
function uuidLesen(text: string): string | null {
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

function endeArtLesen(text: string): EndeArt | null {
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
const GRAU = farbpalette[11]

/** Liest „#007AFF“, „007aff“ oder „#07F“ → „#007AFF“, sonst null */
export function farbeLesen(text: string): string | null {
  let t = trimmen(text).toUpperCase()
  if (t.startsWith('#')) t = t.slice(1)
  if (t.length === 3) t = [...t].map((c) => c + c).join('')
  return /^[0-9A-F]{6}$/.test(t) ? '#' + t : null
}

/** Standard-Kategorien der App (nur Name und Typ – für die Zuordnung beim Import) */
const standardKategorien: Pick<Kategorie, 'name' | 'typ'>[] = [
  ...['Miete', 'Lebensmittel', 'Transport', 'Freizeit', 'Abos', 'Versicherung', 'Kleidung', 'Gesundheit', FALLBACK]
    .map((name) => ({ name, typ: 'Ausgabe' as const })),
  ...['Gehalt', 'Nebenjob', 'Geschenk', 'Erstattung', FALLBACK].map((name) => ({ name, typ: 'Einnahme' as const })),
]

type Zuordnung = (roh: string, typ: BuchungsTyp, notiz: string) => [string, string]

/** Unbekannte Kategorien landen unter „Sonstiges“, der Name bleibt in der Notiz erhalten. */
function zuordnung(bekannt: Pick<Kategorie, 'name' | 'typ'>[]): Zuordnung {
  return (roh, typ, notiz) => {
    const treffer = bekannt.find((k) => k.typ === typ && k.name.toLowerCase() === roh.toLowerCase())
    if (treffer) return [treffer.name, notiz]
    if (roh === '') return [FALLBACK, notiz]
    return [FALLBACK, notiz === '' ? `Kategorie: ${roh}` : `Kategorie: ${roh} – ${notiz}`]
  }
}

// MARK: - Tabellen lesen

interface TeilErgebnis<T> { zeilen: T[]; fehlerhafteZeilen: number[] }

function spaltenFinder(kopf: string[]) {
  const namen = kopf.map((k) => trimmen(k).toLowerCase())
  return (moeglich: string[]): number | null => {
    const i = namen.findIndex((n) => moeglich.includes(n))
    return i < 0 ? null : i
  }
}

function feldLeser(zeile: string[]) {
  return (i: number | null): string => (i === null || i >= zeile.length ? '' : trimmen(zeile[i]))
}

/** Kontoname → Kennung (Name eines vorhandenen Kontos bzw. „Girokonto“/„Bargeld“); undefined = unbekannt */
type KontoLeser = (name: string) => string | undefined
function kontoLeser(konten: Pick<Konto, 'kennung' | 'name'>[]): KontoLeser {
  return (name) => {
    const n = name.trim().toLowerCase()
    const k = konten.find((x) => x.name.trim().toLowerCase() === n)
    if (k) return k.kennung
    if (n === 'girokonto') return GIROKONTO
    if (n === 'bargeld') return BARGELD
    return undefined
  }
}

const mitNotiz = (notiz: string, zusatz: string) => (notiz === '' ? zusatz : `${notiz} – ${zusatz}`)

function buchungenLesen(tabelle: string[][], versatz: number, zuordnen: Zuordnung, kontoAus: KontoLeser): TeilErgebnis<Buchung> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  // Datum kommt aus „Monat“ + „Tag“ – ältere Dateien mit „Datum“-Spalte gehen weiterhin
  const iMonat = spalte(['monat', 'month'])
  const iTag = spalte(['tag', 'day'])
  const iDatum = spalte(['datum', 'date', 'buchungstag'])
  const hatMonatUndTag = iMonat !== null && iTag !== null
  const iBetrag = spalte(['betrag', 'amount', 'summe', 'wert', 'betrag (€)', 'betrag in €'])
  if (iBetrag === null || (!hatMonatUndTag && iDatum === null)) throw new ImportFehler('spaltenFehlen')
  const iTyp = spalte(['typ', 'art', 'type'])
  const iKategorie = spalte(['kategorie', 'category'])
  const iTitel = spalte(['bezeichnung', 'titel', 'beschreibung', 'name', 'verwendungszweck'])
  const iWiederkehrend = spalte(['wiederkehrend', 'monatlich'])
  const iNotiz = spalte(['notiz', 'notizen', 'bemerkung', 'note'])
  const iAuftrag = spalte(['dauerauftrag-id', 'dauerauftrag', 'auftrag-id'])
  const iKonto = spalte(['konto'])
  const iGegenkonto = spalte(['gegenkonto', 'nach konto'])

  const ergebnis: TeilErgebnis<Buchung> = { zeilen: [], fehlerhafteZeilen: [] }
  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)

    let datum: Zeitpunkt | null = null
    if (hatMonatUndTag) datum = datumAusMonatUndTag(feld(iMonat), feld(iTag))
    if (datum === null && iDatum !== null) datum = datumLesen(feld(iDatum))

    const roh = betragLesen(feld(iBetrag))
    if (datum === null || roh === null || roh === 0) {
      ergebnis.fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    // Ohne Typ-Spalte entscheidet das Vorzeichen: negativ = Ausgabe
    let typ = typLesen(feld(iTyp)) ?? (roh < 0 ? 'Ausgabe' : 'Einnahme')
    const auftragID = uuidLesen(feld(iAuftrag))

    // Konten: unbekannte Namen bleiben in der Notiz, die Buchung zählt dann fürs Girokonto
    const kontoText = feld(iKonto), gegenText = feld(iGegenkonto)
    const von = kontoText === '' ? GIROKONTO : kontoAus(kontoText)
    const nach = gegenText === '' ? null : kontoAus(gegenText)
    const umbuchung = nach !== null && nach !== undefined && von !== undefined && nach !== von
    let kategorie: string, notiz: string
    if (umbuchung) {
      typ = 'Ausgabe'
      kategorie = UMBUCHUNG
      notiz = feld(iNotiz)
    } else {
      // „Umbuchung“ ohne erkennbares Zielkonto wird eine normale Buchung
      ;[kategorie, notiz] = zuordnen(nach === null ? feld(iKategorie) : '', typ, feld(iNotiz))
      if (nach !== null) notiz = mitNotiz(notiz, `Umbuchung nach „${gegenText}“`)
    }
    if (von === undefined) notiz = mitNotiz(notiz, `Konto: ${kontoText}`)
    const konto = von === undefined || von === GIROKONTO ? null : von

    ergebnis.zeilen.push({
      kennung: auftragID ? buchungsKennung(auftragID, datum) : neueKennung(),
      titel: feld(iTitel),
      betrag: Math.abs(roh),
      datum,
      typ,
      kategorie,
      notiz,
      // Buchungen aus einem Dauerauftrag nicht zusätzlich als „alt-wiederkehrend“ markieren
      wiederkehrend: auftragID === null && istJa(feld(iWiederkehrend)),
      dauerauftragID: auftragID,
      ...(konto !== null ? { konto } : {}),
      ...(umbuchung ? { gegenkonto: nach } : {}),
    })
  })
  return ergebnis
}

function auftraegeLesen(tabelle: string[][], versatz: number, zuordnen: Zuordnung, jetzt: Zeitpunkt): TeilErgebnis<Dauerauftrag> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  const iBetrag = spalte(['betrag', 'amount', 'summe'])
  const iRhythmus = spalte(['rhythmus', 'intervall', 'wiederholung', 'turnus'])
  const iStart = spalte(['erster termin', 'start', 'beginn', 'ab', 'startdatum'])
  if (iBetrag === null || iRhythmus === null || iStart === null) throw new ImportFehler('auftragSpaltenFehlen')
  const iTyp = spalte(['typ', 'art', 'type'])
  const iKategorie = spalte(['kategorie', 'category'])
  const iTitel = spalte(['bezeichnung', 'titel', 'name', 'beschreibung'])
  const iEndet = spalte(['endet', 'ende'])
  const iEnddatum = spalte(['enddatum', 'bis'])
  const iAnzahl = spalte(['anzahl', 'termine', 'anzahl termine'])
  const iPausiert = spalte(['pausiert', 'pause'])
  const iGebucht = spalte(['eingetragen bis', 'gebucht bis'])
  const iNotiz = spalte(['notiz', 'notizen', 'bemerkung'])
  const iID = spalte(['id', 'kennung', 'dauerauftrag-id'])

  const ergebnis: TeilErgebnis<Dauerauftrag> = { zeilen: [], fehlerhafteZeilen: [] }
  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)

    const roh = betragLesen(feld(iBetrag))
    const rhythmus = rhythmusLesen(feld(iRhythmus))
    const start = datumLesen(feld(iStart), jetzt)
    if (roh === null || roh === 0 || rhythmus === null || start === null) {
      ergebnis.fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    const typ = typLesen(feld(iTyp)) ?? (roh < 0 ? 'Ausgabe' : 'Einnahme')
    const [kategorie, notiz] = zuordnen(feld(iKategorie), typ, feld(iNotiz))

    // Ende: aus der Spalte „Endet“ – oder automatisch aus Enddatum / Anzahl
    const enddatum = datumLesen(feld(iEnddatum), jetzt)
    const anzahl = ganzzahl(feld(iAnzahl))
    let endeArt: EndeArt = endeArtLesen(feld(iEndet))
      ?? (enddatum !== null ? 'datum' : anzahl !== null ? 'anzahl' : 'nie')
    if (endeArt === 'datum' && enddatum === null) endeArt = 'nie'
    if (endeArt === 'anzahl' && (anzahl ?? 0) < 1) endeArt = 'nie'

    const a: Dauerauftrag = {
      kennung: uuidLesen(feld(iID)) ?? neueKennung(),
      titel: feld(iTitel),
      betrag: Math.abs(roh),
      typ,
      kategorie,
      notiz,
      start,
      intervall: rhythmus[0],
      einheit: rhythmus[1],
      endeArt,
      ende: enddatum ?? plusJahre(start, 1),
      anzahl: Math.max(anzahl ?? 12, 1),
      pausiert: istJa(feld(iPausiert)),
      gebuchtBis: datumLesen(feld(iGebucht), jetzt),
      erstelltAm: jetzt,
    }
    // Ohne „Eingetragen bis“: Termine vor heute nicht nachtragen (sonst entstehen Doppelte)
    if (a.gebuchtBis === null) a.gebuchtBis = termine(a, null, tagesAnfang(jetzt) - 1000).at(-1) ?? null
    ergebnis.zeilen.push(a)
  })
  return ergebnis
}

function kategorienLesen(tabelle: string[][], versatz: number): TeilErgebnis<Kategorie> {
  if (tabelle.length === 0) throw new ImportFehler('leer')
  const spalte = spaltenFinder(tabelle[0])
  const iTyp = spalte(['typ', 'art', 'type'])
  const iName = spalte(['name', 'kategorie', 'category'])
  if (iTyp === null || iName === null) throw new ImportFehler('kategorieSpaltenFehlen')
  const iSymbol = spalte(['symbol', 'icon', 'sf-symbol'])
  const iFarbe = spalte(['farbe', 'color', 'hex'])
  const iPosition = spalte(['position', 'reihenfolge', 'nr'])

  const fehlerhafteZeilen: number[] = []
  const gelesen: { k: Kategorie; position: number; zeile: number }[] = []
  const gesehen = new Set<string>()

  tabelle.forEach((zeile, index) => {
    if (index === 0 || istLeereZeile(zeile)) return
    const feld = feldLeser(zeile)
    const name = feld(iName)
    const typ = typLesen(feld(iTyp))
    if (typ === null || name === '') {
      fehlerhafteZeilen.push(index + 1 + versatz)
      return
    }
    // Doppelte (gleicher Name beim gleichen Typ) nur einmal übernehmen
    const schluessel = `${typ}|${name.toLowerCase()}`
    if (gesehen.has(schluessel)) return
    gesehen.add(schluessel)

    // Symbol: Text aus der Datei (evtl. noch ein SF-Symbol – die Umsetzung auf Lucide folgt später)
    const symbol = feld(iSymbol) || 'tag'
    // Farbe: aus der Datei, sonst reihum aus der Palette
    const farbe = farbeLesen(feld(iFarbe)) ?? farbpalette[gelesen.length % farbpalette.length]
    const position = ganzzahl(feld(iPosition)) ?? Number.MAX_SAFE_INTEGER
    gelesen.push({ k: { id: neueKennung(), name, typ, symbol, farbe }, position, zeile: index })
  })

  // Nach Position sortieren (ohne Position: Reihenfolge der Datei)
  const zeilen = gelesen
    .sort((a, b) => (a.position !== b.position ? a.position - b.position : a.zeile - b.zeile))
    .map((g) => g.k)
  return { zeilen, fehlerhafteZeilen }
}

/**
 * Ist die Zeile eine Kopfzeile – und wenn ja, von welcher Tabelle?
 * Es müssen mindestens zwei typische Spaltennamen als eigene Zellen vorkommen.
 */
export function tabellenArt(zeile: string[]): ImportArt | null {
  const n = new Set(zeile.map((f) => trimmen(f).toLowerCase()))
  const betrag = n.has('betrag') || n.has('amount')
  if (betrag && (n.has('rhythmus') || n.has('erster termin'))) return 'auftraege'
  if (betrag && (n.has('monat') || n.has('tag') || n.has('datum'))) return 'buchungen'
  if (!betrag && n.has('typ') && n.has('name')) return 'kategorien'
  return null
}

/**
 * Liest eine Datei mit einer oder mehreren Tabellen untereinander (Buchungen, Daueraufträge, Kategorien).
 * Eine neue Tabelle beginnt dort, wo eine Kopfzeile steht – Leerzeilen sind egal.
 * Wirft `ImportFehler` wie Swift: „leer“, wenn nichts gefunden wurde, oder wenn einer erkannten
 * Tabelle Pflichtspalten fehlen.
 */
export function gesamtLesen(text: string, optionen: LeseOptionen = {}): GesamtErgebnis {
  const jetzt = optionen.jetzt ?? Date.now()
  const sauber = text.startsWith('﻿') ? text.slice(1) : text
  const tabelle = zerlegen(sauber, trennerErkennen(sauber))

  // Blöcke bilden
  const bloecke: { art: ImportArt; start: number; zeilen: string[][] }[] = []
  let unbekannteTabellen = 0
  let block: { art: ImportArt; start: number; zeilen: string[][] } | null = null
  tabelle.forEach((zeile, i) => {
    const art = tabellenArt(zeile)
    if (art !== null) {
      // Kopfzeile gefunden → neue Tabelle beginnen
      block = { art, start: i, zeilen: [zeile] }
      bloecke.push(block)
    } else if (block) {
      // Datenzeile (Leerzeilen bleiben drin, damit die Zeilennummern stimmen)
      block.zeilen.push(zeile)
    } else if (!istLeereZeile(zeile)) {
      // Daten vor der ersten Kopfzeile können keiner Tabelle zugeordnet werden
      unbekannteTabellen = Math.max(unbekannteTabellen, 1)
    }
  })

  // Kategorien zuerst, damit Buchungen/Aufträge derselben Datei sie schon kennen
  const kategorien: Kategorie[] = []
  const fehler: number[] = []
  for (const b of bloecke.filter((b) => b.art === 'kategorien')) {
    const e = kategorienLesen(b.zeilen, b.start)
    kategorien.push(...e.zeilen)
    fehler.push(...e.fehlerhafteZeilen)
  }
  const zuordnen = zuordnung([...(optionen.kategorien ?? standardKategorien), ...kategorien])

  const buchungen: Buchung[] = []
  const auftraege: Dauerauftrag[] = []
  for (const b of bloecke) {
    if (b.art === 'buchungen') {
      const e = buchungenLesen(b.zeilen, b.start, zuordnen, kontoLeser(optionen.konten ?? []))
      buchungen.push(...e.zeilen)
      fehler.push(...e.fehlerhafteZeilen)
    } else if (b.art === 'auftraege') {
      const e = auftraegeLesen(b.zeilen, b.start, zuordnen, jetzt)
      auftraege.push(...e.zeilen)
      fehler.push(...e.fehlerhafteZeilen)
    }
  }

  const istLeer = kategorien.length === 0 && auftraege.length === 0 && buchungen.length === 0
  if (istLeer && unbekannteTabellen === 0) throw new ImportFehler('leer')
  return {
    buchungen,
    kategorien,
    auftraege,
    fehlerhafteZeilen: fehler.sort((a, b) => a - b),
    unbekannteTabellen,
    istLeer,
  }
}

// MARK: - Übernehmen

export interface Bestand {
  buchungen: Buchung[]
  auftraege: Dauerauftrag[]
  kategorien: Kategorie[]
}

export interface UebernahmeErgebnis extends Bestand {
  neueBuchungen: number
  doppelteBuchungen: number
  neueAuftraege: number
  doppelteAuftraege: number
  neueKategorien: number
  geaenderteKategorien: number
  /** Text wie in der App (ohne die Zeile zu fälligen Dauerauftrags-Buchungen) */
  meldung: string
}

/** Schlüssel zum Erkennen doppelter Buchungen (gleicher Tag, Typ, Betrag und Bezeichnung) */
export function schluessel(b: Pick<Buchung, 'datum' | 'typ' | 'betrag' | 'titel'>): string {
  return `${tagesAnfang(b.datum)}|${b.typ}|${b.betrag}|${b.titel.toLowerCase()}`
}

/** Schlüssel zum Erkennen doppelter Daueraufträge */
export function auftragSchluessel(a: Pick<Dauerauftrag, 'typ' | 'betrag' | 'titel' | 'intervall' | 'einheit' | 'start'>): string {
  return `${a.typ}|${a.betrag}|${a.titel.toLowerCase()}|${a.intervall}${a.einheit}|${tagesAnfang(a.start)}`
}

/** „ 2 Zeile(n) konnten nicht gelesen werden (Zeile 3, 7).“ – leer, wenn keine Fehler */
export function fehlerText(fehler: number[]): string {
  if (fehler.length === 0) return ''
  const liste = fehler.slice(0, 10).join(', ')
  return ` ${fehler.length} Zeile(n) konnten nicht gelesen werden (Zeile ${liste}${fehler.length > 10 ? ' …' : ''}).`
}

const ausgabenZuerst = (liste: Kategorie[]) =>
  [...liste.filter((k) => k.typ === 'Ausgabe'), ...liste.filter((k) => k.typ === 'Einnahme')]

/**
 * Übernimmt ein Import-Ergebnis in den Bestand (rein – gibt neue Listen zurück).
 * - Hinzufügen: ergänzt nur Neues; bereits Vorhandenes wird übersprungen (Buchungen werden
 *   mengenweise abgeglichen: zwei gleiche in der Datei, eine vorhanden → eine neue).
 *   Gleichnamige Kategorien bekommen Symbol und Farbe aus der Datei.
 * - Ersetzen: ersetzt nur die Bereiche, die in der Datei enthalten sind, komplett.
 * Danach sollte der Aufrufer fällige Termine der Daueraufträge eintragen (Planer).
 */
export function uebernehmen(bestand: Bestand, e: GesamtErgebnis, ersetzen: boolean): UebernahmeErgebnis {
  const meldungen: string[] = []
  let { buchungen, auftraege, kategorien } = bestand
  let neueKategorien = 0, geaenderteKategorien = 0
  let neueAuftraege = 0, doppelteAuftraege = 0
  let neueBuchungen = 0, doppelteBuchungen = 0

  // 1. Kategorien
  if (e.kategorien.length > 0) {
    if (ersetzen) {
      kategorien = ausgabenZuerst(e.kategorien)
      for (const typ of ['Ausgabe', 'Einnahme'] as const) {
        if (!kategorien.some((k) => k.name === FALLBACK && k.typ === typ)) {
          kategorien.push({ id: neueKennung(), name: FALLBACK, typ, symbol: 'circle-ellipsis', farbe: GRAU })
        }
      }
      neueKategorien = e.kategorien.length
    } else {
      kategorien = [...kategorien]
      for (const k of e.kategorien) {
        const i = kategorien.findIndex((x) => x.typ === k.typ && x.name.toLowerCase() === k.name.toLowerCase())
        if (i >= 0) {
          kategorien[i] = { ...kategorien[i], symbol: k.symbol, farbe: k.farbe }
          geaenderteKategorien++
        } else {
          kategorien.push(k)
          neueKategorien++
        }
      }
      kategorien = ausgabenZuerst(kategorien)
    }
    let t = ersetzen ? `Kategorien ersetzt (${neueKategorien}).` : `${neueKategorien} neue Kategorie(n).`
    if (geaenderteKategorien > 0) t += ` ${geaenderteKategorien} aktualisiert.`
    meldungen.push(t)
  }

  // 2. Daueraufträge
  if (e.auftraege.length > 0) {
    const kennungen = new Set<string>()
    const schluesselSet = new Set<string>()
    const basis = ersetzen ? [] : auftraege
    for (const a of basis) {
      kennungen.add(a.kennung)
      schluesselSet.add(auftragSchluessel(a))
    }
    const neu = [...basis]
    for (const z of e.auftraege) {
      const key = auftragSchluessel(z)
      if (kennungen.has(z.kennung) || schluesselSet.has(key)) { doppelteAuftraege++; continue }
      neu.push(z)
      schluesselSet.add(key)
      kennungen.add(z.kennung)
      neueAuftraege++
    }
    auftraege = neu
    let t = `${neueAuftraege} Dauerauftrag/-aufträge importiert.`
    if (doppelteAuftraege > 0) t += ` ${doppelteAuftraege} schon vorhanden.`
    meldungen.push(t)
  }

  // 3. Buchungen
  if (e.buchungen.length > 0) {
    // Zählt, wie oft jede Buchung schon vorhanden ist (für die Duplikat-Erkennung)
    const vorhanden = new Map<string, number>()
    const basis = ersetzen ? [] : buchungen
    for (const b of basis) {
      const key = schluessel(b)
      vorhanden.set(key, (vorhanden.get(key) ?? 0) + 1)
    }
    const neu = [...basis]
    for (const z of e.buchungen) {
      const key = schluessel(z)
      const anzahl = vorhanden.get(key) ?? 0
      if (anzahl > 0) { vorhanden.set(key, anzahl - 1); doppelteBuchungen++; continue }
      neu.push(z)
      neueBuchungen++
    }
    buchungen = neu
    let t = `${neueBuchungen} Buchung(en) importiert.`
    if (doppelteBuchungen > 0) t += ` ${doppelteBuchungen} schon vorhanden.`
    meldungen.push(t)
  }

  return {
    buchungen, auftraege, kategorien,
    neueBuchungen, doppelteBuchungen, neueAuftraege, doppelteAuftraege, neueKategorien, geaenderteKategorien,
    meldung: meldungen.join('\n') + fehlerText(e.fehlerhafteZeilen),
  }
}

// MARK: - Beispiel & Anleitung (ImportBeispielView)

export function spaltenNamen(art: ImportArt): string[] {
  return art === 'buchungen' ? spalten : art === 'auftraege' ? auftragSpalten : kategorieSpalten
}

export const pflichtSpalten: Record<ImportArt, string[]> = {
  buchungen: ['Monat', 'Tag', 'Betrag'],
  auftraege: ['Betrag', 'Rhythmus', 'Erster Termin'],
  kategorien: ['Typ', 'Name'],
}

/** Spalten, deren Inhalt rechtsbündig stehen soll (Zahlen) */
export const rechtsbuendigeSpalten = ['Tag', 'Betrag', 'Anzahl', 'Position']

/** Beispieldaten (passend zum aktuellen Datum) */
export function beispielZeilen(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string[][] {
  switch (art) {
    case 'buchungen': {
      const monat = (t: Zeitpunkt) => { const d = new Date(t); return `${d.getFullYear()}-${zwei(d.getMonth() + 1)}` }
      const m2 = monat(monatsAnfang(jetzt))
      const m1 = monat(plusMonate(monatsAnfang(jetzt), -1))
      return [
        [m1, '1', 'Einnahme', 'Gehalt', 'Lohn', '2400,00', 'ja', '', '', '', ''],
        [m1, '3', 'Ausgabe', 'Miete', 'Wohnung', '850,00', 'ja', '', '', '', ''],
        [m1, '14', 'Ausgabe', 'Lebensmittel', 'Rewe', '43,20', 'nein', '', '', '', ''],
        [m2, '1', 'Einnahme', 'Gehalt', 'Lohn', '2400,00', 'ja', '', '', '', ''],
        [m2, '2', 'Ausgabe', 'Freizeit', 'Kino', '12,50', 'nein', 'mit Anna', '', '', ''],
      ]
    }
    case 'auftraege': {
      const j = new Date(jetzt).getFullYear()
      return [
        ['Einnahme', 'Gehalt', 'Lohn', '2400,00', 'Monatlich', `01.01.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Miete', 'Wohnung', '850,00', 'Monatlich', `03.01.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Abos', 'Netflix', '13,99', 'Monatlich', `15.03.${j}`, 'Am Datum', `15.02.${j + 1}`, '', 'nein', '', '', ''],
        ['Ausgabe', 'Versicherung', 'Haftpflicht', '64,00', 'Jährlich', `01.02.${j}`, 'Nie', '', '', 'nein', '', '', ''],
        ['Ausgabe', 'Freizeit', 'Fitnessstudio', '29,90', 'Alle 2 Wochen', `05.01.${j}`, 'Nach Anzahl', '', '26', 'nein', '', 'Probe-Abo', ''],
      ]
    }
    case 'kategorien':
      return [
        ['Ausgabe', 'Miete', 'house', '#007AFF', '1'],
        ['Ausgabe', 'Lebensmittel', 'shopping-cart', '#34C759', '2'],
        ['Ausgabe', 'Restaurant', 'utensils', '#FF9500', '3'],
        ['Ausgabe', 'Sonstiges', 'circle-ellipsis', '#8E8E93', '4'],
        ['Einnahme', 'Gehalt', 'banknote', '#34C759', '1'],
        ['Einnahme', 'Sonstiges', 'circle-ellipsis', '#8E8E93', '2'],
      ]
  }
}

/** Das Beispiel als roher CSV-Text (Semikolon, „\n“ – zum Anzeigen) */
export function beispielCSV(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string {
  return [spaltenNamen(art), ...beispielZeilen(art, jetzt)].map((z) => z.join(';')).join('\n')
}

/** Inhalt der Vorlage-Datei (BOM + CRLF wie der Export) */
export function vorlageInhalt(art: ImportArt, jetzt: Zeitpunkt = Date.now()): string {
  return '﻿' + beispielCSV(art, jetzt).replace(/\n/g, '\r\n') + '\r\n'
}

export function vorlageName(art: ImportArt): string {
  return art === 'buchungen' ? 'Finanzplaner_Vorlage.csv'
    : art === 'auftraege' ? 'Dauerauftraege_Vorlage.csv' : 'Kategorien_Vorlage.csv'
}

export interface SpaltenInfo { name: string; pflicht: boolean; text: string }

export function spaltenInfos(art: ImportArt): SpaltenInfo[] {
  const typ: SpaltenInfo = { name: 'Typ', pflicht: false,
    text: '„Einnahme“ oder „Ausgabe“. Fehlt der Typ, gilt: negativer Betrag = Ausgabe, positiver = Einnahme.' }
  const kategorie: SpaltenInfo = { name: 'Kategorie', pflicht: false,
    text: 'Eine der Kategorien unten. Unbekannte Kategorien werden zu „Sonstiges“, der Name landet in der Notiz.' }
  const betrag: SpaltenInfo = { name: 'Betrag', pflicht: true,
    text: 'Zahl mit Komma, z. B. 12,50 oder 1.234,56. Ohne Minus, wenn ein Typ angegeben ist. „€“ ist erlaubt.' }
  const notiz: SpaltenInfo = { name: 'Notiz', pflicht: false, text: 'Freier Text.' }

  switch (art) {
    case 'buchungen':
      return [
        { name: 'Monat', pflicht: true, text: 'Jahr und Monat, z. B. 2026-12. Erkannt werden auch 12.2026, 12/2026 oder Dez 26.' },
        { name: 'Tag', pflicht: true, text: 'Tag im Monat als Zahl, 1 bis 31. Der Tag muss zum Monat passen (kein 31. November).' },
        typ, kategorie,
        { name: 'Bezeichnung', pflicht: false, text: 'Freier Text, z. B. „Rewe“ oder „Miete Dezember“.' },
        betrag,
        { name: 'Wiederkehrend', pflicht: false,
          text: '„ja“ oder „nein“ – nur zur Info. Neue Termine entstehen ausschließlich über Daueraufträge.' },
        notiz,
        { name: 'Dauerauftrag-ID', pflicht: false,
          text: 'Verknüpft die Buchung mit ihrem Dauerauftrag. Wird beim Export ausgefüllt – bei eigenen Zeilen leer lassen.' },
        { name: 'Konto', pflicht: false,
          text: 'Name des Kontos aus dem Tab „Vermögen“, z. B. „Bargeld“. Leer = Girokonto.' },
        { name: 'Gegenkonto', pflicht: false,
          text: 'Nur bei Umbuchungen zwischen eigenen Konten: wohin das Geld geht, z. B. „Tagesgeld“. Das Konto muss in der App angelegt sein.' },
      ]
    case 'auftraege':
      return [
        typ, kategorie,
        { name: 'Bezeichnung', pflicht: false, text: 'Freier Text, z. B. „Miete“ oder „Netflix“.' },
        betrag,
        { name: 'Rhythmus', pflicht: true,
          text: 'Täglich, Wöchentlich, Alle 2 Wochen, Monatlich, Vierteljährlich, Halbjährlich, Jährlich – oder frei wie „Alle 10 Tage“ bzw. „Alle 3 Monate“. Auch „14-tägig“ und „quartalsweise“ werden erkannt.' },
        { name: 'Erster Termin', pflicht: true,
          text: 'Datum des ersten Termins, z. B. 01.01.2026. Alle weiteren Termine werden davon ausgehend berechnet.' },
        { name: 'Endet', pflicht: false,
          text: '„Nie“, „Am Datum“ oder „Nach Anzahl“. Leer: ergibt sich automatisch aus Enddatum bzw. Anzahl.' },
        { name: 'Enddatum', pflicht: false, text: 'Letztes mögliches Datum – nur bei „Am Datum“.' },
        { name: 'Anzahl', pflicht: false, text: 'Anzahl der Termine insgesamt – nur bei „Nach Anzahl“.' },
        { name: 'Pausiert', pflicht: false, text: '„ja“ oder „nein“. Leer bedeutet „nein“.' },
        { name: 'Eingetragen bis', pflicht: false,
          text: 'Datum des zuletzt eingetragenen Termins. Leer lassen: Termine vor heute werden nicht nachgetragen, ab heute geht es automatisch weiter.' },
        notiz,
        { name: 'ID', pflicht: false,
          text: 'Wird von der App vergeben und verbindet Daueraufträge mit ihren Buchungen. Bei neuen Zeilen leer lassen.' },
      ]
    case 'kategorien':
      return [
        { name: 'Typ', pflicht: true, text: '„Ausgabe“ oder „Einnahme“ – jede Kategorie gehört zu genau einer der beiden Listen.' },
        { name: 'Name', pflicht: true,
          text: 'Name der Kategorie. Muss genauso geschrieben sein wie in den Buchungen (Groß-/Kleinschreibung egal).' },
        { name: 'Symbol', pflicht: false,
          text: 'Name eines Symbols, z. B. „house“ oder „shopping-cart“. Leer: Die App vergibt ein Symbol.' },
        { name: 'Farbe', pflicht: false,
          text: 'Hex-Farbcode, z. B. #007AFF (blau) oder #FF9500 (orange). Leer: Die App vergibt eine Farbe.' },
        { name: 'Position', pflicht: false,
          text: 'Reihenfolge innerhalb der Liste (1 = ganz oben). Leer: Reihenfolge der Zeilen in der Datei.' },
      ]
  }
}
