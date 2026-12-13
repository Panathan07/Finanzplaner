/** Bank-Import: Vorschau in Buchungen, Aufträge und Kategorien umsetzen */
import { neueKennung, type Buchung, type Dauerauftrag, type Kategorie, type Zeitpunkt } from '../../../daten/modelle'
import { termine } from '../../planer'
import { normalisiert } from '../../vorschlag'
import { type BankVorschau, type Bestand, einsortieren, type Posten } from './typen'
import { spielraum } from './auftrag'

export interface BankErgebnis {
  buchungen: Buchung[]
  kategorien: Kategorie[]
  auftraege: Dauerauftrag[]
  neueBuchungen: number
  /** Buchungen aus Daueraufträgen, die durch den Bankumsatz ersetzt wurden */
  ersetzteBuchungen: number
  neueKategorien: number
  /** Daueraufträge mit neuem Betrag */
  angepassteAuftraege: number
  neueAuftraege: number
}

/**
 * Übernimmt alle aktiven Posten:
 * - ohne Bezug → neue Buchung
 * - mit Bezug → ersetzt die Buchung des Dauerauftrags (Betrag/Datum der Bank) bzw. kommt als Buchung des Auftrags dazu;
 *   mit „anpassen“ bekommt der Dauerauftrag den Betrag des neuesten Umsatzes, ebenso seine späteren Buchungen mit altem Betrag
 * - mit neuem Auftrag → ein Dauerauftrag je Name (Start = erster Umsatz, eingetragen bis zum letzten)
 * Neue Standard-Kategorien werden nur angelegt, wenn eine übernommene Buchung sie benutzt – oder `alleStandard` gesetzt ist.
 */
export function bankUebernehmen(
  bestand: Bestand,
  vorschau: BankVorschau,
  posten: readonly Posten[],
  alleStandard = true,
  jetzt: Zeitpunkt = Date.now(),
): BankErgebnis {
  const aktiv = posten.filter((p) => p.aktiv)
  const benutzt = new Set(aktiv.map((p) => `${p.buchung.typ}|${p.buchung.kategorie}`))
  let kategorien = [...bestand.kategorien]
  let neueKategorien = 0
  for (const k of vorschau.neueKategorien) {
    if (!alleStandard && !benutzt.has(`${k.typ}|${k.name}`)) continue
    if (kategorien.some((x) => x.typ === k.typ && x.name.toLowerCase() === k.name.toLowerCase())) continue
    kategorien = einsortieren(kategorien, k)
    neueKategorien++
  }

  const buchungen = new Map(bestand.buchungen.map((b) => [b.kennung, b]))
  const auftraege = new Map(bestand.auftraege.map((a) => [a.kennung, a]))
  let neueBuchungen = 0, ersetzteBuchungen = 0, angepassteAuftraege = 0, neueAuftraege = 0
  const neuerBetrag = new Map<string, Posten>()   // Auftrag → neuester Posten mit „anpassen“
  const neueGruppen = new Map<string, Posten[]>()

  for (const p of aktiv) {
    const b = p.buchung
    if (p.bezug) {
      const alt = p.bezug.ersetzt ? buchungen.get(p.bezug.ersetzt) : undefined
      if (alt) {
        buchungen.set(alt.kennung, { ...alt, betrag: b.betrag, datum: b.datum, notiz: alt.notiz || b.notiz })
        ersetzteBuchungen++
      } else {
        const k = neueKennung()
        buchungen.set(k, { ...b, kennung: k, dauerauftragID: p.bezug.kennung })
        neueBuchungen++
      }
      if (p.bezug.anpassen && b.betrag !== p.bezug.betragAlt) {
        const vorher = neuerBetrag.get(p.bezug.kennung)
        if (!vorher || vorher.buchung.datum <= b.datum) neuerBetrag.set(p.bezug.kennung, p)
      }
    } else if (p.neuerAuftrag) {
      const s = `${b.typ}|${normalisiert(b.titel)}`
      neueGruppen.set(s, [...(neueGruppen.get(s) ?? []), p])
    } else {
      const k = neueKennung()
      buchungen.set(k, { ...b, kennung: k })
      neueBuchungen++
    }
  }

  // Neuer Betrag für Daueraufträge – auch spätere, schon eingetragene Termine mit dem alten Betrag
  const ersetzt = new Set(aktiv.map((p) => p.bezug?.ersetzt).filter((k): k is string => !!k))
  for (const [kennung, p] of neuerBetrag) {
    const a = auftraege.get(kennung)
    if (!a) continue
    auftraege.set(kennung, { ...a, betrag: p.buchung.betrag })
    angepassteAuftraege++
    for (const b of buchungen.values()) {
      if (b.dauerauftragID === kennung && b.datum > p.buchung.datum && b.betrag === a.betrag && !ersetzt.has(b.kennung)) {
        buchungen.set(b.kennung, { ...b, betrag: p.buchung.betrag })
      }
    }
  }

  // Neue Daueraufträge (z. B. Abos)
  for (const gruppe of neueGruppen.values()) {
    const sortiert = [...gruppe].sort((x, y) => x.buchung.datum - y.buchung.datum)
    const erster = sortiert[0].buchung, letzter = sortiert[sortiert.length - 1]
    const r = letzter.neuerAuftrag!
    const a: Dauerauftrag = {
      kennung: neueKennung(), titel: letzter.buchung.titel, betrag: letzter.buchung.betrag, typ: erster.typ,
      kategorie: letzter.buchung.kategorie, notiz: '', start: erster.datum, intervall: Math.max(1, r.intervall), einheit: r.einheit,
      endeArt: 'nie', ende: erster.datum, anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: jetzt,
    }
    // Eingetragen bis zum Termin des letzten Umsatzes (Bankdatum kann ein paar Tage abweichen)
    a.gebuchtBis = termine(a, null, letzter.buchung.datum + spielraum(a)).at(-1) ?? letzter.buchung.datum
    auftraege.set(a.kennung, a)
    neueAuftraege++
    for (const p of sortiert) {
      const k = neueKennung()
      buchungen.set(k, { ...p.buchung, kennung: k, dauerauftragID: a.kennung })
      neueBuchungen++
    }
  }

  return {
    buchungen: [...buchungen.values()], kategorien, auftraege: [...auftraege.values()],
    neueBuchungen, ersetzteBuchungen, neueKategorien, angepassteAuftraege, neueAuftraege,
  }
}
