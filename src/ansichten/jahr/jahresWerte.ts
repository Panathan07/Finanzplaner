/** Reine Hilfen für die Jahresübersicht (Port aus JahresView.swift) */
import { summe, type Buchung, type Konto, type Zeitpunkt } from '../../daten/modelle'
import { gespart } from '../../logik/konten'

export interface MonatsWert {
  /** Monatsanfang */
  monat: Zeitpunkt
  einnahmen: number
  ausgaben: number
  anzahl: number
  saldo: number
  /** Umbuchungen auf Sparkonten minus Entnahmen */
  gespart: number
}

/** Einnahmen, Ausgaben und Anzahl für alle 12 Monate eines Jahres */
export function monatsWerte(buchungen: Buchung[], jahr: number, konten: readonly Konto[] = []): MonatsWert[] {
  const proMonat: Buchung[][] = Array.from({ length: 12 }, () => [])
  for (const b of buchungen) {
    const d = new Date(b.datum)
    if (d.getFullYear() === jahr) proMonat[d.getMonth()].push(b)
  }
  return proMonat.map((liste, m) => {
    const einnahmen = summe(liste, 'Einnahme')
    const ausgaben = summe(liste, 'Ausgabe')
    return {
      monat: new Date(jahr, m, 1).getTime(), einnahmen, ausgaben, anzahl: liste.length, saldo: einnahmen - ausgaben,
      gespart: gespart(liste, konten),
    }
  })
}

/**
 * „Schöne“ Achsenwerte von 0 bis über `maximum` (in Cent), Schritte 1/2/5 × 10^n Euro.
 * Gibt mindestens [0, Schritt] zurück, auch wenn alles 0 ist.
 */
export function achsenWerte(maximum: number, ziel = 4): number[] {
  const euro = Math.max(maximum, 0) / 100
  if (euro === 0) return [0, 10000, 20000, 30000]   // leeres Jahr: 0 … 300 €
  const roh = euro / ziel
  const zehner = 10 ** Math.floor(Math.log10(roh))
  const schritt = [1, 2, 2.5, 5, 10].map((f) => f * zehner).find((s) => s >= roh) ?? 10 * zehner
  const schrittCent = Math.max(1, Math.round(schritt * 100))
  const werte: number[] = [0]
  while (werte[werte.length - 1] < maximum) werte.push(werte[werte.length - 1] + schrittCent)
  return werte
}

/** Kurze Euro-Beschriftung für die Achse: „0 €“, „800 €“, „1,5 Tsd. €“ */
export function achsenText(cent: number): string {
  const e = cent / 100
  if (e >= 1000) return `${(e / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 })} Tsd. €`
  return `${e.toLocaleString('de-DE', { maximumFractionDigits: 0 })} €`
}
