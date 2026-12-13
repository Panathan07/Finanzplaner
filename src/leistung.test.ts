/**
 * Messung (kein normaler Test): wie lange brauchen die teuren Auswertungen bei viel Daten?
 * Erfundene 10 Jahre: ~15.000 Buchungen, Girokonto, Tagesgeld, Bargeld, ein Depot mit 5 Wertpapieren.
 * Läuft nur mit `npm run messen` (MESSEN=1).
 */
import { describe, expect, it } from 'vitest'
import { leererBestand } from './daten/arten'
import { unterschied } from './logik/protokoll'
import { sparkasseLesen } from './logik/bank/sparkasse'
import { auszuege, bankUebernehmen, bankVorschau } from './logik/bank/zuordnen'
import { standardKategorien } from './logik/kategorien'
import type { Bewertung, Buchung, Konto, Wertpapier } from './daten/modelle'
import { monatsWerte } from './logik/jahresWerte'
import { depotStand, gespartNachZiel, kontowert, wertFunktion, zurueckJeJahr } from './logik/depot'
import { gesamtVerlauf, mitStand, neuesKonto, standVerlauf } from './logik/konten'

const JAHRE = 10
const JETZT = new Date(2026, 11, 13).getTime()

function daten() {
  let n = 0
  const id = () => `B${n++}`
  const giro: Konto = mitStand({ ...neuesKonto('giro', 'Girokonto', 0), kennung: 'GIROKONTO' }, 500000, new Date(2026 - JAHRE, 0, 1).getTime(), [])
  const tg: Konto = mitStand({ ...neuesKonto('tagesgeld', 'Tagesgeld', 0), kennung: 'TG' }, 0, new Date(2026 - JAHRE, 0, 1).getTime(), [])
  const bar: Konto = mitStand({ ...neuesKonto('bar', 'Bargeld', 0), kennung: 'BAR' }, 0, new Date(2026 - JAHRE, 0, 1).getTime(), [])
  const depot: Konto = { ...neuesKonto('depot', 'S Broker', 0), kennung: 'D' }
  const wertpapiere: Wertpapier[] = [0, 1, 2, 3, 4].map((i) => ({
    kennung: `W${i}`, depot: 'D', name: `Papier ${i}`, isin: null, wkn: null, art: 'etf', waehrung: 'EUR', farbe: '#000', archiviert: false, erstelltAm: 0,
  }))
  const buchungen: Buchung[] = []
  const bewertungen: Bewertung[] = []
  const b = (datum: number, betrag: number, typ: Buchung['typ'], kategorie: string, extra: Partial<Buchung> = {}): Buchung =>
    ({ kennung: id(), titel: kategorie, betrag, datum, typ, kategorie, notiz: '', wiederkehrend: false, dauerauftragID: null, ...extra })
  for (let j = 2026 - JAHRE; j <= 2026; j++) {
    for (let m = 0; m < 12; m++) {
      if (new Date(j, m, 1).getTime() > JETZT) break
      buchungen.push(b(new Date(j, m, 1).getTime(), 300000, 'Einnahme', 'Gehalt'))
      buchungen.push(b(new Date(j, m, 2).getTime(), 90000, 'Ausgabe', 'Miete'))
      buchungen.push(b(new Date(j, m, 3).getTime(), 20000, 'Ausgabe', 'Umbuchung', { gegenkonto: 'TG' }))
      buchungen.push(b(new Date(j, m, 4).getTime(), 10000, 'Ausgabe', 'Umbuchung', { gegenkonto: 'BAR' }))
      for (let w = 0; w < 5; w++) buchungen.push(b(new Date(j, m, 5).getTime(), 5000, 'Ausgabe', 'Umbuchung', { gegenkonto: 'D', wertpapier: `W${w}`, stueck: 50_000_000 }))
      for (let t = 1; t <= 28; t++) {
        // ~100 Alltagsbuchungen im Monat
        for (let k = 0; k < 3; k++) buchungen.push(b(new Date(j, m, t, 12).getTime(), 500 + ((t * 7 + k * 13) % 4000), 'Ausgabe', 'Lebensmittel', k === 2 ? { konto: 'BAR' } : {}))
      }
      if (m % 3 === 0) for (let w = 0; w < 5; w++) {
        bewertungen.push({ kennung: `W${w}|${j}-${m}`, wertpapier: `W${w}`, datum: new Date(j, m, 28).getTime(), wert: 5000 * 12 * (j - 2015) + m * 5000, stueck: null, kurs: null, quelle: 'hand' })
      }
    }
  }
  return { konten: [giro, tg, bar, depot], buchungen, wertpapiere, bewertungen }
}

function messen(name: string, f: () => unknown, laeufe = 5): number {
  f() // aufwärmen
  const start = performance.now()
  for (let i = 0; i < laeufe; i++) f()
  const ms = (performance.now() - start) / laeufe
  console.log(`${name.padEnd(44)} ${ms.toFixed(1).padStart(8)} ms`)
  return ms
}

describe.skipIf(!process.env.MESSEN)('Leistung mit 10 Jahren Daten', () => {
  it('misst die teuren Auswertungen', () => {
    const d = daten()
    const dd = { wertpapiere: d.wertpapiere, bewertungen: d.bewertungen }
    console.log(`\n${d.buchungen.length} Buchungen, ${d.bewertungen.length} Bewertungen\n`)
    const depot = d.konten[3]
    const wert = wertFunktion(d.buchungen, dd)
    const ergebnisse = {
      'Vermögen: Gesamt + Vormonat': messen('Vermögen: Gesamt + Vormonat', () => d.konten.map((k) => [wert(k, JETZT), wert(k, JETZT - 30 * 86_400_000)])),
      'Vermögen: Verlauf 12 Monate': messen('Vermögen: Verlauf 12 Monate (alle Konten)', () => gesamtVerlauf(d.konten, d.buchungen, 12, JETZT, wert)),
      'Depot: Stand': messen('Depot: Stand', () => depotStand(depot, d.buchungen, dd, JETZT)),
      'Depot: Verlauf': messen('Depot: Verlauf 12 Monate', () => standVerlauf(depot, d.buchungen, 12, JETZT, wert)),
      'Depot: Zurück je Jahr': messen('Depot: Zurück je Jahr', () => zurueckJeJahr('D', d.buchungen, dd)),
      'Giro: kontowert': messen('Girokonto: kontowert', () => kontowert(d.konten[0], d.buchungen, dd, JETZT)),
      'Gespart nach Ziel (alles)': messen('Gespart nach Ziel (alle Buchungen)', () => gespartNachZiel(d.buchungen, d.konten, dd)),
      'Jahr: Monatswerte': messen('Jahr: Monatswerte', () => monatsWerte(d.buchungen, 2026, d.konten)),
      // nach jeder Änderung einmal: neue Liste → Index neu aufbauen
      'Index aufbauen': messen('Index neu aufbauen (einmal je Änderung)', () => kontowert(d.konten[0], [...d.buchungen], dd, JETZT)),
    }
    const summe = Object.values(ergebnisse).reduce((s, x) => s + x, 0)
    console.log(`${'Summe (≈ ein Neuzeichnen von Vermögen + Depot + Jahr)'.padEnd(44)} ${summe.toFixed(1).padStart(8)} ms\n`)
    expect(summe).toBeGreaterThan(0)
  })

  it('misst das Änderungsprotokoll nach dem Neuladen', () => {
    const d = daten()
    const alt = { ...leererBestand(), buchungen: d.buchungen, konten: d.konten, wertpapiere: d.wertpapiere, bewertungen: d.bewertungen }
    // Neu geladen = gleiche Inhalte, aber neue Objekte (wie aus IndexedDB)
    const neu = structuredClone(alt)
    neu.buchungen[5] = { ...neu.buchungen[5], betrag: 1 }
    const ms = messen('Protokoll: Unterschied nach Neuladen', () => unterschied(alt, neu, 'Abgleich'))
    expect(unterschied(alt, neu, 'Abgleich')!.arten.buchungen!.geaendert).toBe(1)
    expect(ms).toBeGreaterThan(0)
  })

  it('misst den Import eines großen Kontoauszugs (3 Jahre, ≈ 3 000 Umsätze)', () => {
    const d = daten()
    const bestand = { ...leererBestand(), kategorien: standardKategorien(), buchungen: d.buchungen, konten: d.konten }
    // Erfundener CSV-CAMT-Export: 3 Umsätze am Tag, 60 verschiedene Gegenseiten
    const kopf = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info";"Kategorie"'
    const zeilen = [kopf]
    for (let i = 0; i < 3000; i++) {
      const t = new Date(JETZT - Math.floor(i / 3) * 86_400_000)
      const tag = `${String(t.getDate()).padStart(2, '0')}.${String(t.getMonth() + 1).padStart(2, '0')}.${String(t.getFullYear() % 100).padStart(2, '0')}`
      const wer = `Gegenseite ${i % 60}`
      const betrag = `-${10 + (i * 7) % 90},${String((i * 13) % 100).padStart(2, '0')}`
      zeilen.push(['DE00120300000011112222', tag, tag, 'KARTENZAHLUNG', `Zahlung ${i}`, '', '', 'NOTPROVIDED', '', '', '', wer, `DE0050000094000000${String(i % 60).padStart(4, '0')}`, 'TESTDEFFXXX', betrag, 'EUR', 'Umsatz gebucht', ''].map((x) => `"${x}"`).join(';'))
    }
    const text = zeilen.join('\r\n')
    const datei = sparkasseLesen(text, JETZT)
    expect(datei.umsaetze).toHaveLength(3000)
    const lesen = messen('Import: Datei lesen (3 000 Zeilen)', () => sparkasseLesen(text, JETZT))
    const vorschau = messen('Import: Vorschau zuordnen (gegen 12 276 Buchungen)', () => bankVorschau(datei, bestand, JETZT))
    const v = bankVorschau(datei, bestand, JETZT)
    const ueber = messen('Import: Übernehmen', () => bankUebernehmen(bestand, v, v.posten))
    messen('Import: Auszüge erkennen', () => auszuege(datei, new Map()))
    console.log(`${'Import zusammen'.padEnd(44)} ${(lesen + vorschau + ueber).toFixed(1).padStart(8)} ms\n`)
  })
})
