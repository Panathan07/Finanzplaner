import { describe, expect, it } from 'vitest'
import { GIROKONTO, UMBUCHUNG, type Bewertung, type Buchung, type Konto, type Wertpapier } from '../daten/modelle'
import {
  bewertungSetzen, depotStand, eingezahlt, fifo, gespartNachKonto, gespartNachZiel, wertVeraltet, isinGueltig, kontowert, stueckAusText, stueckText,
  wertpapierWert, zurueckJeJahr,
} from './depot'
import { gesamtVerlauf, mitStand, neuesKonto } from './konten'

const tag = (d: number, m: number, j = 2026) => new Date(j, m - 1, d).getTime()
const S = (n: number) => Math.round(n * 1_000_000)

const depot: Konto = { ...neuesKonto('depot', 'S Broker', 0), kennung: 'DEPOT' }
const tg: Konto = { ...neuesKonto('tagesgeld', 'Tagesgeld', 0), kennung: 'TG' }
const giro: Konto = neuesKonto('giro', undefined, 0)
const world: Wertpapier = {
  kennung: 'W', depot: 'DEPOT', name: 'MSCI World', isin: 'IE00B4L5Y983', wkn: null, art: 'etf', waehrung: 'EUR', farbe: '#AF52DE',
  archiviert: false, erstelltAm: 0,
}
const apple: Wertpapier = { ...world, kennung: 'A', name: 'Apple', art: 'aktie', waehrung: 'USD', farbe: '#5856D6', erstelltAm: 1 }

let n = 0
/** Kauf (Giro → Depot) bzw. Verkauf (betrag < 0: Depot → Giro) */
function wp(datum: number, betrag: number, wertpapier: string | null, extra: Partial<Buchung> = {}): Buchung {
  const kauf = betrag > 0
  return {
    kennung: `B${++n}`, titel: 'S Broker', betrag: Math.abs(betrag), datum, typ: 'Ausgabe', kategorie: UMBUCHUNG, notiz: '',
    wiederkehrend: false, dauerauftragID: null, ...(kauf ? { gegenkonto: 'DEPOT' } : { konto: 'DEPOT', gegenkonto: GIROKONTO }),
    wertpapier, ...extra,
  }
}
function dividende(datum: number, betrag: number, wertpapier: string): Buchung {
  return {
    kennung: `D${++n}`, titel: 'Dividende', betrag, datum, typ: 'Einnahme', kategorie: 'Zinsen & Dividenden', notiz: '',
    wiederkehrend: false, dauerauftragID: null, wertpapier,
  }
}
const bew = (wertpapier: string, datum: number, wert: number, stueck: number | null = null): Bewertung =>
  ({ kennung: `${wertpapier}|${datum}`, wertpapier, datum, wert, stueck, kurs: null, quelle: 'hand' })

describe('Eingezahlt und Wert', () => {
  const buchungen = [wp(tag(1, 9), 10_000, 'W'), wp(tag(1, 10), 10_000, 'W'), wp(tag(15, 10), -5_000, 'W'), wp(tag(1, 11), 10_000, 'W')]

  it('eingezahlt = Käufe − Verkäufe, auch an einem Stichtag', () => {
    expect(eingezahlt(world, 'DEPOT', buchungen, tag(30, 11))).toEqual({ kaeufe: 30_000, verkaeufe: 5_000, netto: 25_000 })
    expect(eingezahlt(world, 'DEPOT', buchungen, tag(30, 9)).netto).toBe(10_000)
    expect(eingezahlt({ ...world, vorher: { eingezahlt: 50_000, stueck: null, datum: tag(1, 1) } }, 'DEPOT', buchungen, tag(30, 11)).netto).toBe(75_000)
  })

  it('ohne Bewertung ist der Wert das Eingezahlte', () => {
    expect(wertpapierWert(world, buchungen, [], tag(30, 11))).toMatchObject({ wert: 25_000, stand: null })
  })

  it('mit Bewertung: Wert vom Stichtag plus spätere Käufe, minus Verkäufe; Käufe am selben Tag sind schon drin', () => {
    const bewertungen = [bew('W', tag(1, 10), 21_500)]
    expect(wertpapierWert(world, buchungen, bewertungen, tag(30, 11))).toMatchObject({ wert: 21_500 - 5_000 + 10_000, stand: tag(1, 10) })
    // vor der Bewertung zählt sie nicht
    expect(wertpapierWert(world, buchungen, bewertungen, tag(30, 9)).wert).toBe(10_000)
  })

  it('zählt Stück mit, solange sie bekannt sind', () => {
    const mit = [wp(tag(1, 9), 10_000, 'W', { stueck: S(1.25) }), wp(tag(1, 10), 10_000, 'W', { stueck: S(1.1), stueckGeschaetzt: true })]
    expect(wertpapierWert(world, mit, [], tag(30, 11))).toMatchObject({ stueck: S(2.35), geschaetzt: true })
    expect(wertpapierWert(world, [...mit, wp(tag(2, 10), 1_000, 'W')], [], tag(30, 11)).stueck).toBeNull()
    // eine Bewertung mit Stück setzt den Stand neu
    expect(wertpapierWert(world, [...mit, wp(tag(2, 10), 1_000, 'W')], [bew('W', tag(3, 10), 22_000, S(2.4))], tag(30, 11)).stueck).toBe(S(2.4))
  })

  it('Depot gesamt mit nicht zugeordneten Umbuchungen', () => {
    const alle = [...buchungen, wp(tag(5, 11), 2_000, null), wp(tag(6, 11), 3_000, 'A')]
    const d = { wertpapiere: [world, apple], bewertungen: [bew('W', tag(1, 10), 21_500), bew('A', tag(20, 11), 3_300)] }
    expect(depotStand(depot, alle, d, tag(30, 11))).toEqual({
      wert: 26_500 + 3_300 + 2_000, eingezahlt: 25_000 + 3_000 + 2_000, stand: tag(1, 10), neuesteBewertung: tag(20, 11), ohneZuordnung: 2_000,
    })
  })

  it('kontowert: Depot ohne Inhalt hat keinen Stand, andere Konten wie bisher', () => {
    expect(kontowert(depot, [], { wertpapiere: [] })).toBeNull()
    expect(kontowert(depot, [], { wertpapiere: [world] }, tag(30, 11))).toBe(0)
    const g = mitStand(giro, 100_000, tag(1, 9), [])
    expect(kontowert(g, buchungen, {}, tag(30, 11))).toBe(100_000 - 25_000)
  })

  it('Gesamtverlauf enthält den Depotwert', () => {
    const g = mitStand(giro, 100_000, tag(31, 8), [])
    const d = { wertpapiere: [world], bewertungen: [bew('W', tag(1, 11), 40_000)] }
    const v = gesamtVerlauf([g, depot], buchungen, 3, tag(30, 11), (k, t) => kontowert(k, buchungen, d, t))
    // Sept.: Giro 90.000 + Depot 10.000; Okt.: 85.000 + 15.000; Nov.: 75.000 + (40.000 + 10.000 Kauf am 1.11. schon drin) = 75.000 + 40.000
    expect(v.map((p) => p.stand)).toEqual([100_000, 100_000, 115_000])
  })
})

describe('FIFO', () => {
  it('Beispiel aus dem Plan: 10 zu 100 €, 10 zu 120 €, Verkauf 10 zu 130 € → 300 € Gewinn, Rest-Einstand 1.200 €', () => {
    const b = [wp(tag(10, 1), 100_000, 'W', { stueck: S(10) }), wp(tag(10, 6), 120_000, 'W', { stueck: S(10) }), wp(tag(10, 12), -130_000, 'W', { stueck: S(10) })]
    const f = fifo(world, b)!
    expect(f.verkaeufe).toEqual([{ kennung: b[2].kennung, datum: tag(10, 12), erloes: 130_000, einstand: 100_000, gewinn: 30_000, laut: 'fifo' }])
    expect(f).toMatchObject({ einstand: 120_000, stueck: S(10) })
  })

  it('teilt Posten anteilig und bevorzugt den Gewinn laut Abrechnung', () => {
    const b = [wp(tag(10, 1), 100_000, 'W', { stueck: S(10) }), wp(tag(10, 6), -65_000, 'W', { stueck: S(5), gewinn: 14_210 })]
    const f = fifo(world, b)!
    expect(f.verkaeufe[0]).toMatchObject({ einstand: 50_000, gewinn: 14_210, laut: 'abrechnung' })
    expect(f).toMatchObject({ einstand: 50_000, stueck: S(5) })
  })

  it('rechnet nicht ohne Stückzahlen (keine Schätzung)', () => {
    expect(fifo(world, [wp(tag(10, 1), 100_000, 'W'), wp(tag(10, 6), -50_000, 'W', { stueck: S(5) })])).toBeNull()
    expect(fifo(world, [wp(tag(10, 1), 100_000, 'W', { stueck: S(1) }), wp(tag(10, 6), -50_000, 'W', { stueck: S(5) })])).toBeNull()
    expect(fifo({ ...world, vorher: { eingezahlt: 5_000, stueck: null, datum: 0 } }, [])).toBeNull()
  })

  it('Bestand von vor der App ist der älteste Posten', () => {
    const w = { ...world, vorher: { eingezahlt: 80_000, stueck: S(10), datum: tag(1, 1, 2025) } }
    const f = fifo(w, [wp(tag(10, 6), 120_000, 'W', { stueck: S(10) }), wp(tag(10, 12), -130_000, 'W', { stueck: S(10) })])!
    expect(f.verkaeufe[0]).toMatchObject({ einstand: 80_000, gewinn: 50_000 })
  })
})

describe('Zurück und Gespart', () => {
  it('Verkäufe, Dividenden und Gewinn laut Abrechnung je Jahr', () => {
    const b = [wp(tag(1, 3, 2025), -20_000, 'W', { gewinn: 2_000 }), dividende(tag(1, 6, 2025), 1_234, 'W'), dividende(tag(1, 6, 2026), 2_000, 'A'),
      dividende(tag(2, 6, 2026), 999, 'FREMD')]
    expect(zurueckJeJahr('DEPOT', b, { wertpapiere: [world, apple] })).toEqual([
      { jahr: 2026, verkaeufe: 0, dividenden: 2_000, gewinn: 0 },
      { jahr: 2025, verkaeufe: 20_000, dividenden: 1_234, gewinn: 2_000 },
    ])
  })

  it('Gespart je Ziel: Tagesgeld und je Wertpapier, ohne Zuordnung extra', () => {
    const umbuchungTg: Buchung = { ...wp(tag(1, 11), 20_000, null), gegenkonto: 'TG', wertpapier: undefined }
    const b = [umbuchungTg, wp(tag(2, 11), 15_000, 'W'), wp(tag(3, 11), 5_000, 'A'), wp(tag(4, 11), 1_000, null), wp(tag(5, 11), -2_000, 'A')]
    const z = gespartNachZiel(b, [giro, tg, depot], { wertpapiere: [world, apple] })
    expect(z.map((x) => [x.name, x.betrag])).toEqual([['Tagesgeld', 20_000], ['MSCI World', 15_000], ['Apple', 3_000], ['S Broker (ohne Zuordnung)', 1_000]])
    // Im Monat kurz je Konto: Depot zusammengefasst
    expect(gespartNachKonto(z, [giro, tg, depot]).map((x) => [x.name, x.betrag])).toEqual([['Tagesgeld', 20_000], ['S Broker', 19_000]])
  })

  it('Erinnerung, wenn der Wert alt ist oder fehlt', () => {
    const s = (neueste: number | null, eingezahlt = 1_000) => ({ wert: 0, eingezahlt, stand: neueste, neuesteBewertung: neueste, ohneZuordnung: 0 })
    expect(wertVeraltet(s(null), tag(1, 11))).toBe(true)
    expect(wertVeraltet(s(null, 0), tag(1, 11))).toBe(false)
    expect(wertVeraltet(s(tag(1, 10)), tag(1, 11))).toBe(false)
    expect(wertVeraltet(s(tag(1, 8)), tag(1, 11))).toBe(true)
  })
})

describe('Hilfen', () => {
  it('Stück als Text', () => {
    expect(stueckAusText('12,5')).toBe(S(12.5))
    expect(stueckAusText('0,123456')).toBe(123_456)
    expect(stueckAusText('1.000')).toBe(S(1000))
    expect(stueckAusText('1,1234567')).toBeNull()
    expect(stueckAusText('abc')).toBeNull()
    expect(stueckText(S(2.35))).toBe('2,35')
  })

  it('ISIN mit Prüfziffer', () => {
    expect(isinGueltig('DE0007164600')).toBe(true)
    expect(isinGueltig('IE00B4L5Y983')).toBe(true)
    expect(isinGueltig('US0378331005')).toBe(true)
    expect(isinGueltig('de 0007164600')).toBe(true)
    expect(isinGueltig('DE0007164601')).toBe(false)
    expect(isinGueltig('DE000716460')).toBe(false)
  })

  it('eine Bewertung je Tag', () => {
    const l = bewertungSetzen([], { wertpapier: 'W', datum: tag(1, 11) + 3_600_000, wert: 100, stueck: null, kurs: null, quelle: 'hand' })
    const l2 = bewertungSetzen(l, { wertpapier: 'W', datum: tag(1, 11), wert: 200, stueck: null, kurs: null, quelle: 'hand' })
    expect(l2).toHaveLength(1)
    expect(l2[0]).toMatchObject({ wert: 200, datum: tag(1, 11), kennung: `W|${tag(1, 11)}` })
  })
})
