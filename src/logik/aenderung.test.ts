import { describe, expect, it } from 'vitest'
import type { Bestand, Buchung } from '../daten/modelle'
import { aenderungAnwenden, istLeer, verbinden } from './aenderung'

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
