import { describe, expect, it } from 'vitest'
import type { Buchung } from '../../daten/modelle'
import { achsenText, achsenWerte, monatsWerte } from './jahresWerte'

const buchung = (datum: Date, betrag: number, typ: Buchung['typ']): Buchung => ({
  kennung: String(Math.random()), titel: '', betrag, datum: datum.getTime(), typ,
  kategorie: 'Sonstiges', notiz: '', wiederkehrend: false, dauerauftragID: null,
})

describe('monatsWerte', () => {
  it('summiert je Monat und ignoriert andere Jahre', () => {
    const w = monatsWerte([
      buchung(new Date(2026, 0, 1, 0, 0), 1000, 'Einnahme'),
      buchung(new Date(2026, 0, 31, 23, 59), 300, 'Ausgabe'),
      buchung(new Date(2026, 11, 31), 500, 'Ausgabe'),
      buchung(new Date(2025, 11, 31), 999, 'Ausgabe'),
      buchung(new Date(2027, 0, 1), 999, 'Einnahme'),
    ], 2026)
    expect(w).toHaveLength(12)
    expect(w[0]).toMatchObject({ einnahmen: 1000, ausgaben: 300, anzahl: 2, saldo: 700 })
    expect(w[11]).toMatchObject({ einnahmen: 0, ausgaben: 500, anzahl: 1, saldo: -500 })
    expect(w.slice(1, 11).every((m) => m.anzahl === 0)).toBe(true)
    expect(w[3].monat).toBe(new Date(2026, 3, 1).getTime())
  })
})

describe('achsenWerte', () => {
  it('liefert runde Schritte bis über das Maximum', () => {
    expect(achsenWerte(350_000)).toEqual([0, 100_000, 200_000, 300_000, 400_000])
    expect(achsenWerte(80_00)).toEqual([0, 20_00, 40_00, 60_00, 80_00])
    expect(achsenWerte(1)).toEqual([0, 1])
  })
  it('hat bei einem leeren Jahr trotzdem eine Achse', () => {
    expect(achsenWerte(0).length).toBeGreaterThan(1)
  })
})

describe('achsenText', () => {
  it('kürzt Tausender', () => {
    expect(achsenText(0)).toBe('0 €')
    expect(achsenText(80_000)).toBe('800 €')
    expect(achsenText(150_000)).toBe('1,5 Tsd. €')
  })
})
