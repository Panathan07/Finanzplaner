/**
 * Umsatz-Export der Sparkasse (Internetbanking › Umsätze › Export) lesen:
 * „CSV-CAMT V2“ und „CSV-MT940“. Die Rohfelder (IBAN, Referenzen …) leben nur im Speicher –
 * weitergegeben werden nur die Felder von `Bankumsatz`, und auch die erst nach dem Bereinigen.
 */
import type { Zeitpunkt } from '../../daten/modelle'
import { betragLesen, datumLesen, tabelleAusText } from '../csv'
import { nummerNormal } from './erkennung'

export interface Bankumsatz {
  datum: Zeitpunkt
  /** in Cent, mit Vorzeichen (negativ = Ausgabe) */
  betrag: number
  /** Begünstigter/Zahlungspflichtiger – roh, noch nicht bereinigt */
  gegenseite: string
  /** Verwendungszweck – roh, noch nicht bereinigt */
  zweck: string
  /** z. B. LASTSCHRIFT, KARTENZAHLUNG, LOHN GEHALT */
  buchungstext: string
  /**
   * Nur im Speicher (für die Kontoerkennung, werden nie gespeichert): IBAN bzw. Kontonummer des eigenen Kontos
   * („Auftragskonto“) und der Gegenseite – vereinheitlicht, leer wenn unbekannt
   */
  auftragskonto?: string
  gegenkonto?: string
}

export interface BankDatei {
  format: 'CAMT' | 'MT940'
  umsaetze: Bankumsatz[]
  /** noch nicht gebuchte Umsätze („Umsatz vorgemerkt“) – übersprungen */
  vorgemerkt: number
  /** Umsätze in anderer Währung – übersprungen */
  fremdwaehrung: number
  /** Zeilennummern (wie in Excel), die nicht gelesen werden konnten */
  fehlerhafteZeilen: number[]
  /** Beträge standen in Cent in der Datei („-4567“ statt „-45,67“) */
  inCent: boolean
}

/** Ganzzahl ohne Komma/Punkt, z. B. „-4567“ oder „+ 120 EUR“ */
const GANZZAHL = /^[+\-−]?\d+$/
const ohneZusatz = (text: string) => text.replace(/€|EUR|\s/gi, '')

/**
 * Stehen die Beträge in Cent? Die Sparkasse schreibt Euro immer mit zwei Nachkommastellen („-12,00“).
 * Hat also kein einziger Betrag ein Komma oder einen Punkt, sind es Cent.
 */
export function betraegeInCent(betraege: string[]): boolean {
  const gefuellt = betraege.map(ohneZusatz).filter((b) => b !== '')
  return gefuellt.length > 0 && gefuellt.every((b) => GANZZAHL.test(b))
}

const klein = (s: string) => s.trim().toLowerCase()

/** Spaltenindex über mögliche Namen (Groß-/Kleinschreibung und ä/ae egal) */
function finder(kopf: string[]) {
  const namen = kopf.map((k) => klein(k).replace(/ä/g, 'ae').replace(/ü/g, 'ue').replace(/ö/g, 'oe'))
  return (...moeglich: string[]): number | null => {
    const i = namen.findIndex((n) => moeglich.includes(n))
    return i < 0 ? null : i
  }
}

/** Kopfzeile eines Sparkasse-Exports? */
export function istSparkasseKopf(zeile: string[]): boolean {
  const s = finder(zeile)
  return s('auftragskonto') !== null && s('buchungstag') !== null && s('betrag') !== null
    && s('beguenstigter/zahlungspflichtiger') !== null
}

/** Ist der Text ein Sparkasse-Export (Kopfzeile in den ersten Zeilen)? */
export function istSparkasseExport(text: string): boolean {
  return tabelleAusText(text).slice(0, 5).some(istSparkasseKopf)
}

export function sparkasseLesen(text: string, jetzt: Zeitpunkt = Date.now()): BankDatei {
  const tabelle = tabelleAusText(text)
  const kopfIndex = tabelle.findIndex(istSparkasseKopf)
  if (kopfIndex < 0) throw new Error('Das ist kein Umsatz-Export der Sparkasse (Kopfzeile nicht gefunden).')
  const s = finder(tabelle[kopfIndex])
  const iTag = s('buchungstag')!
  const iBetrag = s('betrag')!
  const iGegen = s('beguenstigter/zahlungspflichtiger')!
  const iZweck = s('verwendungszweck')
  const iText = s('buchungstext')
  const iWaehrung = s('waehrung', 'währung')
  const iInfo = s('info')
  const iAuftragskonto = s('auftragskonto')
  const iGegenkonto = s('kontonummer/iban', 'kontonummer', 'iban')
  const iBlz = s('blz')
  const format = s('glaeubiger id', 'mandatsreferenz') !== null ? 'CAMT' : 'MT940'

  const feld = (zeile: string[], i: number | null) => (i === null || i >= zeile.length ? '' : zeile[i].trim())
  const inCent = betraegeInCent(tabelle.slice(kopfIndex + 1).map((z) => feld(z, iBetrag)))
  const ergebnis: BankDatei = { format, umsaetze: [], vorgemerkt: 0, fremdwaehrung: 0, fehlerhafteZeilen: [], inCent }
  const betragAus = (text: string): number | null => {
    if (!inCent) return betragLesen(text)
    const zahl = Number(ohneZusatz(text).replace('−', '-'))
    return Number.isSafeInteger(zahl) ? zahl : null
  }

  for (let r = kopfIndex + 1; r < tabelle.length; r++) {
    const zeile = tabelle[r]
    if (zeile.every((f) => f.trim() === '')) continue
    if (klein(feld(zeile, iInfo)).includes('vorgemerkt')) { ergebnis.vorgemerkt++; continue }
    const waehrung = feld(zeile, iWaehrung).toUpperCase()
    if (waehrung !== '' && waehrung !== 'EUR') { ergebnis.fremdwaehrung++; continue }
    const datum = datumLesen(feld(zeile, iTag), jetzt)
    const betrag = betragAus(feld(zeile, iBetrag))
    if (datum === null || betrag === null || betrag === 0) {
      ergebnis.fehlerhafteZeilen.push(r + 1)
      continue
    }
    ergebnis.umsaetze.push({
      datum,
      betrag,
      gegenseite: feld(zeile, iGegen),
      zweck: feld(zeile, iZweck),
      buchungstext: feld(zeile, iText),
      auftragskonto: nummerNormal(feld(zeile, iAuftragskonto)),
      // MT940: Kontonummer + BLZ, CAMT: IBAN
      gegenkonto: nummerNormal(feld(zeile, iBlz) !== '' && feld(zeile, iGegenkonto) !== ''
        ? `${feld(zeile, iBlz)}/${feld(zeile, iGegenkonto)}` : feld(zeile, iGegenkonto)),
    })
  }
  return ergebnis
}
