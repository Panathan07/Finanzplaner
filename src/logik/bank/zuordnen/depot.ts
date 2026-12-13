/**
 * Bank-Import: Umsätze mit einem Broker oder einer Fondsgesellschaft (S Broker, Deka, Union Investment …) erkennen
 * und – wenn es ein Depot gibt – als Umbuchung mit Wertpapier eintragen.
 *
 * Kauf/Sparplan  → Umbuchung Giro → Depot
 * Verkauf        → Umbuchung Depot → Giro
 * Dividende      → Einnahme (mit Wertpapier)
 * Gebühr/Steuer  → Ausgabe (keine Umbuchung)
 */
import { GIROKONTO, type Buchung, type Konto, type Wertpapier } from '../../../daten/modelle'
import { isinGueltig, stueckAusText } from '../../depot'
import { normalisiert } from '../../vorschlag'
import { artVon } from '../../konten'
import type { Bankumsatz } from '../sparkasse'
import type { Posten } from './typen'

/** Bekannte Broker und Fondsgesellschaften – `name` ist auch die Bezeichnung der Buchung */
export const ANBIETER: readonly { name: string; muster: RegExp }[] = [
  { name: 'S Broker', muster: /\bs[\s-]?broker\b/i },
  { name: 'Deka', muster: /\bdeka(?:bank)?\b/i },
  { name: 'Union Investment', muster: /\bunion[\s-]?investment\b/i },
  { name: 'DWS', muster: /\bdws\b/i },
  { name: 'Fondsdepot Bank', muster: /\bfondsdepot[\s-]?bank\b/i },
  { name: 'ebase', muster: /\bebase\b|european bank for financial services/i },
  { name: 'Trade Republic', muster: /\btrade[\s-]?republic\b/i },
  { name: 'Scalable Capital', muster: /\bscalable(?:[\s-]?capital)?\b/i },
  { name: 'flatex', muster: /\bflatex\b/i },
  { name: 'Smartbroker', muster: /\bsmartbroker\b|\bdab[\s-]bnp\b/i },
  { name: 'Baader Bank', muster: /\bbaader[\s-]?bank\b/i },
  { name: 'MEAG', muster: /\bmeag\b/i },
  { name: 'Fidelity', muster: /\bfidelity\b/i },
]

/** Wertpapier-Stichwörter – auch ohne bekannten Anbieter ein Depot-Umsatz */
const WERTPAPIER_WORT = /wertpapier(?:kauf|verkauf|abrechnung|e\b)|\bwp[\s.-]?(?:abrechnung|kauf|verkauf|sparplan)\b|fonds[\s-]?sparplan|\betf[\s-]?sparplan\b|sparplanausf(?:ü|ue)hrung|\bisin\b/i
const DIVIDENDE_WORT = /dividende|aussch(?:ü|ue)ttung|ertragsgutschrift|ertr(?:ä|ae)gnisgutschrift/i
const ERTRAG_WORT = /dividende|aussch(?:ü|ue)ttung|ertragsgutschrift|ertr(?:ä|ae)gnis|kupon|zinsgutschrift/i
/** Gebühren und Steuern des Depots – eine Ausgabe, keine Umbuchung */
const KOSTEN_WORT = /geb(?:ü|ue)hr|entgelt|depotf(?:ü|ue)hrung|depotpreis|verwahr|vorabpauschale|kapitalertrags?steuer|solidarit(?:ä|ae)tszuschlag|kirchensteuer|abgeltung/i
const VERKAUF_WORT = /verkauf|r(?:ü|ue)ckgabe|r(?:ü|ue)cknahme|auszahlung|entnahme/i
const KAUF_WORT = /kauf|sparplan|sparrate|anlage|einzahlung|zeichnung|order/i

export type DepotArt = 'kauf' | 'verkauf' | 'ertrag' | 'kosten'

export interface DepotUmsatz {
  /** erkannter Anbieter (null = nur Wertpapier-Stichwort) */
  anbieter: string | null
  art: DepotArt
}

/** Ist der Umsatz einer mit Broker/Fondsgesellschaft? Und welcher Art? */
export function depotUmsatz(u: Pick<Bankumsatz, 'gegenseite' | 'zweck' | 'buchungstext' | 'betrag'>): DepotUmsatz | null {
  const text = `${u.gegenseite} ${u.buchungstext} ${u.zweck}`
  const anbieter = ANBIETER.find((a) => a.muster.test(text))?.name ?? null
  // Ohne Anbieter: Wertpapier-Stichwort – oder eine Dividende (nicht aber Zinsen vom Tagesgeld)
  if (!anbieter && !WERTPAPIER_WORT.test(text) && !(u.betrag > 0 && DIVIDENDE_WORT.test(text))) return null
  const rein = u.betrag > 0
  const zweck = `${u.buchungstext} ${u.zweck}`
  const richtung: DepotArt = rein ? 'verkauf' : 'kauf'
  if (rein && ERTRAG_WORT.test(zweck) && !VERKAUF_WORT.test(zweck)) return { anbieter, art: 'ertrag' }
  // Kauf/Verkauf vor Kosten: eine Abrechnung nennt oft auch die Gebühr („Wertpapierkauf … Provision“)
  if (VERKAUF_WORT.test(zweck) || KAUF_WORT.test(zweck)) return { anbieter, art: richtung }
  if (KOSTEN_WORT.test(zweck)) return { anbieter, art: 'kosten' }
  return { anbieter, art: richtung }
}

/**
 * Depot für einen Umsatz: das Depot, dessen Name zum Anbieter passt („Deka-Depot“), sonst das einzige.
 * Bei mehreren Depots ohne passenden Namen das erste – dann bitte prüfen.
 */
export function depotFuer(anbieter: string | null, konten: readonly Konto[]): { depot: string; sicher: boolean } | null {
  const depots = konten.filter((k) => k.art === 'depot' && !k.archiviert)
  if (depots.length === 0) return null
  if (anbieter) {
    const kern = normalisiert(anbieter).replace(/\s/g, '')
    const passend = depots.filter((d) => normalisiert(d.name).replace(/\s/g, '').includes(kern))
    if (passend.length === 1) return { depot: passend[0].kennung, sicher: true }
  }
  return { depot: depots[0].kennung, sicher: depots.length === 1 }
}

/** Gültige ISINs im (rohen) Verwendungszweck */
export function isinsIn(text: string): string[] {
  return [...text.toUpperCase().matchAll(/\b([A-Z]{2}[A-Z0-9]{9}\d)\b/g)].map((m) => m[1]).filter(isinGueltig)
}

/** Stückzahl im Verwendungszweck („STK 1,234“, „0,5 Stück“) in Millionstel – oder null */
export function stueckIn(text: string): number | null {
  const m = /\b(?:stk|st(?:ü|ue)ck|anteile)\.?\s*:?\s*(\d{1,9}(?:,\d{1,6})?)\b|\b(\d{1,9}(?:,\d{1,6})?)\s*(?:stk|st(?:ü|ue)ck|anteile)\b/i.exec(text)
  if (!m) return null
  const wert = stueckAusText(m[1] ?? m[2])
  return wert && wert > 0 ? wert : null
}

const einfach = (s: string) => normalisiert(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

/**
 * Früher zugeordnete Wertpapiere: erkannte Bezeichnung (bzw. Titel) → Wertpapier der jüngsten Buchung.
 * Daraus lernt der Import, dass z. B. „Deka“ immer der „Deka-Fonds X“ ist.
 */
export function wertpapiereGelernt(buchungen: readonly Buchung[]): Map<string, string> {
  const m = new Map<string, string>()
  for (const b of [...buchungen].sort((x, y) => x.datum - y.datum)) {
    if (b.wertpapier) m.set(einfach(b.bankName ?? b.titel), b.wertpapier)
  }
  return m
}

/**
 * Wertpapier zu einem Depot-Umsatz: über ISIN, WKN oder Namen im Verwendungszweck, sonst wie früher bei derselben
 * Gegenseite, sonst das einzige Wertpapier unter den Kandidaten.
 */
export function wertpapierFuer(
  zweck: string,
  titel: string,
  kandidaten: readonly Wertpapier[],
  gelernt: ReadonlyMap<string, string>,
): { kennung: string; grund: string } | null {
  const liste = kandidaten.filter((w) => !w.archiviert)
  if (liste.length === 0) return null
  const isins = new Set(isinsIn(zweck))
  const perIsin = liste.find((w) => w.isin && isins.has(w.isin.toUpperCase()))
  if (perIsin) return { kennung: perIsin.kennung, grund: 'ISIN' }
  const worte = new Set(zweck.toUpperCase().split(/[^A-Z0-9]+/))
  const perWkn = liste.find((w) => w.wkn && worte.has(w.wkn.toUpperCase()))
  if (perWkn) return { kennung: perWkn.kennung, grund: 'WKN' }
  const text = ` ${einfach(zweck)} `
  const perName = liste.find((w) => {
    const name = einfach(w.name)
    return name.length >= 4 && text.includes(` ${name} `)
  })
  if (perName) return { kennung: perName.kennung, grund: 'Name' }
  const frueher = gelernt.get(einfach(titel))
  if (frueher && liste.some((w) => w.kennung === frueher)) return { kennung: frueher, grund: 'wie früher' }
  if (liste.length === 1) return { kennung: liste[0].kennung, grund: 'einziges Wertpapier' }
  return null
}

/**
 * Wertpapiere, die für eine Zeile der Vorschau in Frage kommen: bei einer Umbuchung ins/aus dem Depot die des Depots,
 * bei einer Einnahme (Dividende) alle. Leer = keine Auswahl anzeigen.
 */
export function wertpapierAuswahl(p: Posten, konten: readonly Konto[], wertpapiere: readonly Wertpapier[]): Wertpapier[] {
  const b = p.buchung
  const offen = wertpapiere.filter((w) => !w.archiviert || w.kennung === b.wertpapier)
  if (b.gegenkonto) {
    const depot = [b.gegenkonto, b.konto ?? GIROKONTO].find((k) => artVon(k, konten) === 'depot')
    return depot ? offen.filter((w) => w.depot === depot) : []
  }
  return b.typ === 'Einnahme' && (b.wertpapier || /dividende/i.test(b.kategorie)) ? offen : []
}

/** Wertpapier einer Zeile von Hand setzen (null = ohne) – eine erkannte Stückzahl gilt dann nicht mehr */
export function wertpapierSetzen(posten: readonly Posten[], nr: number, kennung: string | null): Posten[] {
  return posten.map((p) => {
    if (p.nr !== nr) return p
    const { wertpapier: _w, stueck: _s, ...rest } = p.buchung
    return { ...p, buchung: kennung ? { ...rest, wertpapier: kennung } : rest }
  })
}
