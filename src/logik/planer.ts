/**
 * Daueraufträge: Termine berechnen und fällige Buchungen eintragen.
 * Entspricht `Terminplan`, `Dauerauftrag` und `Planer` aus Dauerauftrag.swift.
 */
import type { Bewertung, Buchung, Dauerauftrag, Einheit, EndeArt, Zeitpunkt } from '../daten/modelle'
import { plusJahre, plusMonate, plusTage, tagesAnfang, tagesEnde } from './datum'
import { sha256 } from './sha256'

export const einheitText: Record<Einheit, [string, string]> = {
  tage: ['Tag', 'Tage'],
  wochen: ['Woche', 'Wochen'],
  monate: ['Monat', 'Monate'],
  jahre: ['Jahr', 'Jahre'],
}

/** Wie oft pro Monat (ungefähr) – für die Monatsübersicht */
const proMonatFaktor: Record<Einheit, number> = { tage: 30.44, wochen: 4.348, monate: 1, jahre: 1 / 12 }

export const endeArtTitel: Record<EndeArt, string> = { nie: 'Nie', datum: 'Am Datum', anzahl: 'Nach Anzahl' }

export type RhythmusVorlage =
  | 'nie' | 'taeglich' | 'woechentlich' | 'zweiwoechentlich' | 'monatlich'
  | 'vierteljaehrlich' | 'halbjaehrlich' | 'jaehrlich' | 'eigener'

export const rhythmusVorlagen: { id: RhythmusVorlage; titel: string; werte: [number, Einheit] | null }[] = [
  { id: 'nie', titel: 'Nie', werte: null },
  { id: 'taeglich', titel: 'Täglich', werte: [1, 'tage'] },
  { id: 'woechentlich', titel: 'Wöchentlich', werte: [1, 'wochen'] },
  { id: 'zweiwoechentlich', titel: 'Alle 2 Wochen', werte: [2, 'wochen'] },
  { id: 'monatlich', titel: 'Monatlich', werte: [1, 'monate'] },
  { id: 'vierteljaehrlich', titel: 'Vierteljährlich', werte: [3, 'monate'] },
  { id: 'halbjaehrlich', titel: 'Halbjährlich', werte: [6, 'monate'] },
  { id: 'jaehrlich', titel: 'Jährlich', werte: [1, 'jahre'] },
  { id: 'eigener', titel: 'Eigener Rhythmus …', werte: null },
]

export function passendeVorlage(intervall: number, einheit: Einheit): RhythmusVorlage {
  return rhythmusVorlagen.find((v) => v.werte?.[0] === intervall && v.werte?.[1] === einheit)?.id ?? 'eigener'
}

/** Nur die Felder, die für die Terminberechnung zählen (auch für die Formular-Vorschau) */
export type Terminplan = Pick<Dauerauftrag, 'start' | 'intervall' | 'einheit' | 'endeArt' | 'ende' | 'anzahl'>

/** n-ter Termin (0 = erster). Immer vom Start aus gerechnet, damit z. B. der 31. nicht „wandert“. */
export function termin(p: Terminplan, n: number): Zeitpunkt {
  const schritt = n * Math.max(p.intervall, 1)
  switch (p.einheit) {
    case 'tage': return plusTage(p.start, schritt)
    case 'wochen': return plusTage(p.start, schritt * 7)
    case 'monate': return plusMonate(p.start, schritt)
    case 'jahre': return plusJahre(p.start, schritt)
  }
}

function erlaubt(p: Terminplan, n: number, datum: Zeitpunkt): boolean {
  switch (p.endeArt) {
    case 'nie': return true
    case 'datum': return datum <= tagesEnde(p.ende)
    case 'anzahl': return n < p.anzahl
  }
}

/** Alle Termine nach `nach` (exklusiv) bis `bis` (inklusiv) */
export function termine(p: Terminplan, nach: Zeitpunkt | null, bis: Zeitpunkt, maximal = 5000): Zeitpunkt[] {
  const ergebnis: Zeitpunkt[] = []
  for (let n = 0; n < 50_000; n++) {
    const d = termin(p, n)
    if (d > bis || !erlaubt(p, n, d)) break
    if (nach === null || d > nach) {
      ergebnis.push(d)
      if (ergebnis.length >= maximal) break
    }
  }
  return ergebnis
}

/** Die nächsten `k` Termine nach `nach` */
export function naechste(p: Terminplan, k: number, nach: Zeitpunkt | null): Zeitpunkt[] {
  const ergebnis: Zeitpunkt[] = []
  for (let n = 0; ergebnis.length < k && n < 50_000; n++) {
    const d = termin(p, n)
    if (!erlaubt(p, n, d)) break
    if (nach === null || d > nach) ergebnis.push(d)
  }
  return ergebnis
}

export function rhythmusText(p: Pick<Terminplan, 'intervall' | 'einheit'>): string {
  const v = passendeVorlage(p.intervall, p.einheit)
  if (v !== 'eigener') return rhythmusVorlagen.find((x) => x.id === v)!.titel
  return `Alle ${p.intervall} ${einheitText[p.einheit][p.intervall === 1 ? 0 : 1]}`
}

const kurzDatum = (t: Zeitpunkt) => new Date(t).toLocaleDateString('de-DE')

/** Kurzbeschreibung des Zeitraums für die Formulare */
export function beschreibung(p: Terminplan): string {
  const ab = kurzDatum(p.start)
  switch (p.endeArt) {
    case 'nie':
      return `${rhythmusText(p)} ab ${ab}, ohne Enddatum.`
    case 'datum': {
      const n = termine(p, null, tagesEnde(p.ende)).length
      return `${rhythmusText(p)} vom ${ab} bis ${kurzDatum(p.ende)} – ${n} Termin${n === 1 ? '' : 'e'}.`
    }
    case 'anzahl':
      return `${rhythmusText(p)} ab ${ab}, ${p.anzahl} Termin${p.anzahl === 1 ? '' : 'e'} – letzter am ${kurzDatum(termin(p, p.anzahl - 1))}.`
  }
}

export function naechsterTermin(a: Dauerauftrag): Zeitpunkt | null {
  return naechste(a, 1, a.gebuchtBis)[0] ?? null
}

export function istBeendet(a: Dauerauftrag): boolean {
  return naechsterTermin(a) === null
}

/** Ungefährer Betrag pro Monat in Cent (für die Übersicht) */
export function proMonat(a: Dauerauftrag): number {
  return Math.round((a.betrag * proMonatFaktor[a.einheit]) / Math.max(a.intervall, 1))
}

/** Noch offene Termine (nur bei Ende am Datum / nach Anzahl) */
export function verbleibend(a: Dauerauftrag): number | null {
  return a.endeArt === 'nie' ? null : termine(a, a.gebuchtBis, Number.MAX_SAFE_INTEGER, 10_000).length
}

/**
 * Feste Kennung für die Buchung eines Dauerauftrags an einem Tag – genau wie in Swift
 * (SHA-256 von „KENNUNG|J-M-T“, als UUID Version 5 formatiert). Trägt jedes Gerät denselben
 * Termin selbst ein, entsteht so dieselbe Kennung – also kein Duplikat.
 */
export function buchungsKennung(auftragKennung: string, datum: Zeitpunkt): string {
  const d = new Date(datum)
  const text = `${auftragKennung.toUpperCase()}|${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
  const b = sha256(new TextEncoder().encode(text)).slice(0, 16)
  b[6] = (b[6] & 0x0f) | 0x50
  b[8] = (b[8] & 0x3f) | 0x80
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function buchungAm(a: Dauerauftrag, datum: Zeitpunkt, bewertungen: readonly Bewertung[] = []): Buchung {
  const b: Buchung = {
    kennung: buchungsKennung(a.kennung, datum),
    titel: a.titel,
    betrag: a.betrag,
    datum,
    typ: a.typ,
    kategorie: a.kategorie,
    notiz: a.notiz,
    wiederkehrend: false,
    dauerauftragID: a.kennung,
  }
  // Umbuchungen (auch Sparpläne) behalten ihre Konten
  if (a.konto) b.konto = a.konto
  if (a.gegenkonto) b.gegenkonto = a.gegenkonto
  if (a.wertpapier) {
    b.wertpapier = a.wertpapier
    const stueck = stueckSchaetzen(a.wertpapier, a.betrag, datum, bewertungen)
    if (stueck !== null) {
      b.stueck = stueck
      b.stueckGeschaetzt = true
    }
  }
  return b
}

/**
 * Stückzahl einer Sparrate aus dem letzten eingetragenen Wert mit Stückzahl (Kurs = Wert / Stück).
 * Nur eine Schätzung – der echte Kurs am Ausführungstag weicht ab.
 */
export function stueckSchaetzen(
  wertpapier: string,
  betrag: number,
  datum: Zeitpunkt,
  bewertungen: readonly Bewertung[],
): number | null {
  let letzte: Bewertung | null = null
  for (const b of bewertungen) {
    if (b.wertpapier !== wertpapier || b.stueck === null || b.stueck <= 0 || b.wert <= 0 || b.datum > datum) continue
    if (!letzte || b.datum > letzte.datum) letzte = b
  }
  if (!letzte || letzte.stueck === null) return null
  return Math.round((betrag * letzte.stueck) / letzte.wert)
}

/** Pause beenden: Termine aus der Pausenzeit werden übersprungen, ab heute geht es normal weiter. */
export function fortsetzen(a: Dauerauftrag, jetzt: Zeitpunkt = Date.now()): Dauerauftrag {
  const gestern = tagesAnfang(jetzt) - 1000
  const letzter = termine(a, a.gebuchtBis, gestern).at(-1)
  return { ...a, gebuchtBis: letzter ?? a.gebuchtBis, pausiert: false }
}

/**
 * Alle fälligen Termine (bis einschließlich Stichtag) als neue Buchungen.
 * Gibt die neuen Buchungen und die geänderten Aufträge (mit neuem `gebuchtBis`) zurück.
 */
export function faelligeBuchungen(
  auftraege: Dauerauftrag[],
  stichtag: Zeitpunkt = Date.now(),
  bewertungen: readonly Bewertung[] = [],
): { buchungen: Buchung[]; auftraege: Dauerauftrag[] } {
  const buchungen: Buchung[] = []
  const geaendert: Dauerauftrag[] = []
  for (const a of auftraege) {
    if (a.pausiert) continue
    const daten = termine(a, a.gebuchtBis, tagesEnde(stichtag))
    if (daten.length === 0) continue
    for (const d of daten) buchungen.push(buchungAm(a, d, bewertungen))
    geaendert.push({ ...a, gebuchtBis: daten.at(-1)! })
  }
  return { buchungen, auftraege: geaendert }
}

export interface GeplanterTermin {
  auftrag: Dauerauftrag
  datum: Zeitpunkt
}

/** Alle offenen Termine im Zeitraum (für Vorschau und Monatsansicht) */
export function geplanteTermine(auftraege: Dauerauftrag[], von: Zeitpunkt, bis: Zeitpunkt): GeplanterTermin[] {
  const ergebnis: GeplanterTermin[] = []
  for (const a of auftraege) {
    if (a.pausiert) continue
    for (const d of termine(a, a.gebuchtBis, bis)) if (d >= von) ergebnis.push({ auftrag: a, datum: d })
  }
  return ergebnis.sort((x, y) => x.datum - y.datum)
}

/** Felder, die beim Bearbeiten eines Dauerauftrags auf seine eingetragenen Buchungen übertragen werden können */
const UEBERTRAGBAR = ['titel', 'betrag', 'typ', 'kategorie', 'notiz', 'konto', 'gegenkonto', 'wertpapier'] as const

/**
 * Änderungen am Dauerauftrag auf seine schon eingetragenen Buchungen übertragen (z. B. um einen Tippfehler zu
 * korrigieren). Je geändertem Feld werden nur Buchungen angepasst, die noch den alten Wert haben – einzeln
 * geänderte Buchungen (etwa mit dem echten Betrag aus dem Kontoauszug) bleiben so, wie sie sind.
 * Gibt nur die geänderten Buchungen zurück.
 */
export function aufBuchungenAnwenden(
  alt: Dauerauftrag,
  neu: Pick<Dauerauftrag, 'titel' | 'betrag' | 'typ' | 'kategorie' | 'notiz'> & Partial<Pick<Dauerauftrag, 'konto' | 'gegenkonto' | 'wertpapier'>>,
  buchungen: readonly Buchung[],
): Buchung[] {
  // fehlend und null bedeuten dasselbe (Girokonto bzw. keine Umbuchung)
  const wert = (e: Partial<Pick<Dauerauftrag, (typeof UEBERTRAGBAR)[number]>>, f: (typeof UEBERTRAGBAR)[number]) => e[f] ?? null
  const felder = UEBERTRAGBAR.filter((f) => wert(alt, f) !== wert(neu, f))
  if (felder.length === 0) return []
  const kennung = alt.kennung.toUpperCase()
  const ergebnis: Buchung[] = []
  for (const b of buchungen) {
    if (b.dauerauftragID?.toUpperCase() !== kennung) continue
    let geaendert: Buchung | null = null
    for (const f of felder) {
      if (wert(b, f) !== wert(alt, f)) continue
      geaendert = { ...(geaendert ?? b), [f]: wert(neu, f) }
    }
    if (geaendert) ergebnis.push(geaendert)
  }
  return ergebnis
}
