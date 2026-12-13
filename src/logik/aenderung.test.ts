import { describe, expect, it } from 'vitest'
import type { Bestand, Buchung } from '../daten/modelle'
import { ALLE_ARTEN, kennungVon } from '../daten/arten'
import { beispiel } from '../daten/beispiele.test-hilfe'
import { aenderungAnwenden, istLeer, umkehren, verbinden } from './aenderung'

const b = (kennung: string, betrag = 100): Buchung =>
  ({ kennung, titel: kennung, betrag, datum: 0, typ: 'Ausgabe', kategorie: 'X', notiz: '', wiederkehrend: false, dauerauftragID: null })
const bestand: Bestand = { buchungen: [b('A'), b('B')], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] }

describe('Änderungssatz', () => {
  it('ersetzt, ergänzt und löscht; Unverändertes bleibt dasselbe Objekt', () => {
    const neu = aenderungAnwenden(bestand, { sichern: { buchungen: [b('B', 200), b('C')] }, loeschen: { buchungen: ['A'] } })
    expect(neu.buchungen.map((x) => [x.kennung, x.betrag])).toEqual([['B', 200], ['C', 100]])
    expect(neu.auftraege).toBe(bestand.auftraege)
    expect(bestand.buchungen).toHaveLength(2)   // Original unverändert
  })
  it('ganze Listen werden ersetzt', () => {
    expect(aenderungAnwenden(bestand, { konten: [] }).konten).toEqual([])
    expect(aenderungAnwenden(bestand, {}).buchungen).toBe(bestand.buchungen)
  })
  it('verbinden: spätere Änderung gewinnt, Löschen hebt Sichern auf und umgekehrt', () => {
    const z = verbinden({ sichern: { buchungen: [b('A', 1)] } }, { sichern: { buchungen: [b('A', 2), b('C')] } }, { loeschen: { buchungen: ['C'] } })
    expect(z.sichern!.buchungen!.map((x) => [x.kennung, x.betrag])).toEqual([['A', 2]])
    expect(z.loeschen!.buchungen).toEqual(['C'])
    const w = verbinden({ loeschen: { buchungen: ['A'] } }, { sichern: { buchungen: [b('A')] } })
    expect(w.loeschen!.buchungen).toEqual([])
    expect(istLeer(verbinden(null, {}))).toBe(true)
    expect(istLeer({ konten: [] })).toBe(false)
  })
})

describe('Änderungssatz für alle Arten', () => {
  const konto = (kennung: string, name = kennung) => ({ kennung, name, art: 'tagesgeld' as const, archiviert: false, erstelltAm: 0 }) as unknown as Bestand['konten'][number]
  it('Konten auch einzeln sichern und löschen', () => {
    const start = { ...bestand, konten: [konto('K1'), konto('K2')] }
    const neu = aenderungAnwenden(start, { sichern: { konten: [konto('K2', 'neu'), konto('K3')] }, loeschen: { konten: ['K1'] } })
    expect(neu.konten.map((k) => [k.kennung, k.name])).toEqual([['K2', 'neu'], ['K3', 'K3']])
  })
  it('erst ersetzen, dann einzeln – und spätere ganze Liste verwirft frühere Einzeländerungen', () => {
    const z = verbinden({ sichern: { konten: [konto('A')] } }, { konten: [konto('B')] }, { sichern: { konten: [konto('C')] } })
    expect(z.konten!.map((k) => k.kennung)).toEqual(['B'])
    expect(z.sichern!.konten!.map((k) => k.kennung)).toEqual(['C'])
    expect(aenderungAnwenden(bestand, z).konten.map((k) => k.kennung)).toEqual(['B', 'C'])
  })
})

describe('Rückgängig (umkehren)', () => {
  /** Inhalt je Art, unabhängig von der Reihenfolge */
  const inhalt = (x: Bestand) => Object.fromEntries(ALLE_ARTEN.map((art) => [art,
    (x[art] as unknown[]).map((e) => JSON.stringify(e)).sort()]))
  const voll = (nr: number): Bestand => {
    const e = beispiel(nr)
    return { buchungen: [e.buchungen], auftraege: [e.auftraege], vorlagen: [e.vorlagen], kategorien: [e.kategorien],
      konten: [e.konten], wertpapiere: [e.wertpapiere], bewertungen: [e.bewertungen] }
  }

  it('Löschen, Ändern und Anlegen kommen zurück', () => {
    const start = { ...bestand, buchungen: [b('A'), b('B'), b('C')] }
    const a = { sichern: { buchungen: [b('B', 999), b('N')] }, loeschen: { buchungen: ['A', 'gibts-nicht'] } }
    const nach = aenderungAnwenden(start, a)
    const zurueck = aenderungAnwenden(nach, umkehren(start, a))
    expect(inhalt(zurueck)).toEqual(inhalt(start))
  })

  it('ersetzte Listen und gemischte Sätze über alle Arten', () => {
    const start = voll(1)
    const zwei = beispiel(2)
    const a = verbinden(
      { konten: [zwei.konten], kategorien: [] },
      { sichern: { konten: [{ ...zwei.konten, kennung: 'K-neu' }], buchungen: [zwei.buchungen], auftraege: [{ ...start.auftraege[0], titel: 'geändert' }] } },
      { loeschen: { vorlagen: [kennungVon('vorlagen', start.vorlagen[0])], bewertungen: [start.bewertungen[0].kennung] } },
      { sichern: { wertpapiere: [zwei.wertpapiere] } },
    )
    const nach = aenderungAnwenden(start, a)
    expect(inhalt(nach)).not.toEqual(inhalt(start))
    expect(inhalt(aenderungAnwenden(nach, umkehren(start, a)))).toEqual(inhalt(start))
  })

  it('zufällige Sätze', () => {
    let saat = 7
    const zufall = (n: number) => { saat = (saat * 1103515245 + 12345) % 2 ** 31; return saat % n }
    for (let lauf = 0; lauf < 200; lauf++) {
      const start = { ...bestand, buchungen: Array.from({ length: zufall(6) }, (_, i) => b(`K${i}`, zufall(500))) }
      const kennung = () => `K${zufall(8)}`
      const a = {
        sichern: { buchungen: Array.from({ length: zufall(4) }, () => b(kennung(), zufall(500))) },
        loeschen: { buchungen: Array.from({ length: zufall(4) }, kennung) },
      }
      // doppelte Kennungen im selben Satz sind nicht erlaubt (verbinden räumt sie auf)
      const sauber = verbinden(a)
      const nach = aenderungAnwenden(start, sauber)
      expect(inhalt(aenderungAnwenden(nach, umkehren(start, sauber)))).toEqual(inhalt(start))
    }
  })
})
