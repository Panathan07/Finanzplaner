/** CSV übernehmen: Gelesenes mit dem Bestand zusammenführen, ohne Duplikate */
import { FALLBACK, neueKennung, type Buchung, type Dauerauftrag, type Kategorie } from '../../daten/modelle'
import { tagesAnfang } from '../datum'
import { type GesamtErgebnis } from './typen'
import { GRAU } from './lesen'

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
