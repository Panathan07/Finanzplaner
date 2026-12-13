/** Bank-Import: Konten der Datei (Auszüge und Startwahl) */
import { GIROKONTO, istUmbuchung, kontoVon, type Konto } from '../../../daten/modelle'
import { nummerNormal } from '../erkennung'
import type { BankDatei } from '../sparkasse'
import { type Posten } from './typen'

/** Ein Auftragskonto der Datei (eine Datei kann Umsätze mehrerer eigener Konten enthalten) */
export interface Auszug {
  /** Kontonummer – nur im Speicher; leer, wenn die Datei keine enthält */
  nummer: string
  anzahl: number
  /** wiedererkanntes eigenes Konto (Kennung) */
  erkannt: string | null
}

/** Auftragskonten der Datei, das mit den meisten Umsätzen zuerst */
export function auszuege(datei: BankDatei, treffer: ReadonlyMap<string, string>): Auszug[] {
  const anzahl = new Map<string, number>()
  for (const u of datei.umsaetze) {
    const n = nummerNormal(u.auftragskonto ?? '')
    anzahl.set(n, (anzahl.get(n) ?? 0) + 1)
  }
  return [...anzahl].map(([nummer, n]) => ({ nummer, anzahl: n, erkannt: treffer.get(nummer) ?? null }))
    .sort((a, b) => b.anzahl - a.anzahl)
}

/**
 * Vorauswahl: erkannte Konten wie erkannt. Sonst das größte unbekannte Auftragskonto als Girokonto – wenn das
 * Girokonto weder erkannt wurde noch schon eine gespeicherte Nummer hat –, alle übrigen als neues Konto (`null`).
 */
export function startWahl(liste: readonly Auszug[], konten: readonly Konto[]): Map<string, string | null> {
  const wahl = new Map<string, string | null>()
  const giro = konten.find((k) => k.kennung === GIROKONTO)
  let giroFrei = !liste.some((a) => a.erkannt === GIROKONTO) && (giro?.erkennung.length ?? 0) === 0
  for (const a of liste) {
    if (a.erkannt) wahl.set(a.nummer, a.erkannt)
    else if (giroFrei || a.nummer === '') { wahl.set(a.nummer, GIROKONTO); giroFrei = false }
    else wahl.set(a.nummer, null)
  }
  return wahl
}

/** Das andere Konto einer Umbuchung aus Sicht des Postens (null = keine Umbuchung) */
export function umbuchungGegen(p: Posten): string | null {
  if (!istUmbuchung(p.buchung)) return null
  return kontoVon(p.buchung) === p.konto ? p.buchung.gegenkonto! : kontoVon(p.buchung)
}
