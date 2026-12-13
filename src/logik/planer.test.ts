import { describe, expect, it } from 'vitest'
import type { Bewertung, Buchung, Dauerauftrag } from '../daten/modelle'
import { ausAppleDatum } from './datum'
import {
  aufBuchungenAnwenden, stueckSchaetzen,
  beschreibung, buchungsKennung, faelligeBuchungen, fortsetzen, geplanteTermine, naechste, proMonat,
  rhythmusText, termine, verbleibend,
} from './planer'

const tag = (j: number, m: number, t: number) => new Date(j, m - 1, t).getTime()
const iso = (x: number) => new Date(x).toLocaleDateString('sv-SE')   // „2026-01-31“

function auftrag(teil: Partial<Dauerauftrag> = {}): Dauerauftrag {
  return {
    kennung: '6F61EE73-CCD6-4025-AA87-4AD4A7BBE879', titel: 'Miete', betrag: 41500, typ: 'Ausgabe',
    kategorie: 'Miete', notiz: '', start: tag(2026, 1, 31), intervall: 1, einheit: 'monate',
    endeArt: 'nie', ende: tag(2026, 12, 31), anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: 0,
    ...teil,
  }
}

describe('Kennung wie in der Swift-App', () => {
  it('ergibt dieselbe UUID wie die echte Speicherdatei', () => {
    // Aus Finanzen-Sync.json: Buchungen des Dauerauftrags „Miete“
    expect(buchungsKennung('6F61EE73-CCD6-4025-AA87-4AD4A7BBE879', ausAppleDatum(815180400)))
      .toBe('1D06997E-FF49-5654-B2C0-2A9282F08106')
    expect(buchungsKennung('6F61EE73-CCD6-4025-AA87-4AD4A7BBE879', ausAppleDatum(817772400)))
      .toBe('E7283D99-4930-5378-8DD3-3E1376D08626')
  })
  it('hängt nur vom Tag ab, nicht von der Uhrzeit', () => {
    const a = buchungsKennung('ABC', tag(2026, 3, 5))
    expect(buchungsKennung('ABC', tag(2026, 3, 5) + 13 * 3600_000)).toBe(a)
    expect(buchungsKennung('ABC', tag(2026, 3, 6))).not.toBe(a)
  })
})

describe('Termine', () => {
  it('Monatsende wandert nicht (31. → 28./29. → 31.)', () => {
    const t = termine(auftrag(), null, tag(2026, 5, 31)).map(iso)
    expect(t).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31'])
  })
  it('Schaltjahr', () => {
    expect(termine(auftrag({ start: tag(2028, 1, 31) }), null, tag(2028, 2, 29)).map(iso)).toEqual(['2028-01-31', '2028-02-29'])
  })
  it('wöchentlich, alle 2 Wochen, täglich, jährlich', () => {
    expect(termine(auftrag({ start: tag(2026, 1, 1), einheit: 'wochen' }), null, tag(2026, 1, 22)).length).toBe(4)
    expect(termine(auftrag({ start: tag(2026, 1, 1), einheit: 'wochen', intervall: 2 }), null, tag(2026, 1, 31)).map(iso))
      .toEqual(['2026-01-01', '2026-01-15', '2026-01-29'])
    expect(termine(auftrag({ start: tag(2026, 1, 1), einheit: 'tage' }), null, tag(2026, 1, 10)).length).toBe(10)
    expect(termine(auftrag({ start: tag(2024, 2, 29), einheit: 'jahre' }), null, tag(2026, 12, 31)).map(iso))
      .toEqual(['2024-02-29', '2025-02-28', '2026-02-28'])
  })
  it('über die Zeitumstellung bleibt der Tag gleich', () => {
    const t = termine(auftrag({ start: tag(2026, 3, 28), einheit: 'tage' }), null, tag(2026, 3, 31)).map(iso)
    expect(t).toEqual(['2026-03-28', '2026-03-29', '2026-03-30', '2026-03-31'])
  })
  it('Ende am Datum und nach Anzahl', () => {
    expect(termine(auftrag({ endeArt: 'datum', ende: tag(2026, 3, 31) }), null, tag(2027, 1, 1)).length).toBe(3)
    expect(termine(auftrag({ endeArt: 'anzahl', anzahl: 2 }), null, tag(2027, 1, 1)).length).toBe(2)
  })
  it('nach (exklusiv) und naechste', () => {
    const a = auftrag({ gebuchtBis: tag(2026, 2, 28) })
    expect(naechste(a, 2, a.gebuchtBis).map(iso)).toEqual(['2026-03-31', '2026-04-30'])
  })
})

describe('Planer', () => {
  it('trägt fällige Termine ein und setzt gebuchtBis', () => {
    const { buchungen, auftraege } = faelligeBuchungen([auftrag()], tag(2026, 3, 31) + 10 * 3600_000)
    expect(buchungen.map((b) => iso(b.datum))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31'])
    expect(buchungen[0]).toMatchObject({ betrag: 41500, dauerauftragID: auftrag().kennung, titel: 'Miete' })
    expect(iso(auftraege[0].gebuchtBis!)).toBe('2026-03-31')
    // zweiter Lauf: nichts mehr fällig
    expect(faelligeBuchungen(auftraege, tag(2026, 3, 31)).buchungen).toHaveLength(0)
  })
  it('pausierte Aufträge bleiben stehen', () => {
    expect(faelligeBuchungen([auftrag({ pausiert: true })], tag(2026, 6, 1)).buchungen).toHaveLength(0)
  })
  it('fortsetzen überspringt die Pausenzeit', () => {
    const a = fortsetzen(auftrag({ pausiert: true, gebuchtBis: tag(2026, 1, 31) }), tag(2026, 5, 15))
    expect(a.pausiert).toBe(false)
    expect(iso(a.gebuchtBis!)).toBe('2026-04-30')
  })
  it('geplante Termine im Monat', () => {
    const g = geplanteTermine([auftrag({ gebuchtBis: tag(2026, 1, 31) })], tag(2026, 3, 1), tag(2026, 3, 31) + 86399_000)
    expect(g.map((x) => iso(x.datum))).toEqual(['2026-03-31'])
  })
})

describe('Umbuchungen und Sparpläne', () => {
  it('Umbuchungs-Daueraufträge behalten ihre Konten', () => {
    const a = auftrag({ kategorie: 'Umbuchung', konto: null, gegenkonto: 'TG' })
    const { buchungen } = faelligeBuchungen([a], tag(2026, 1, 31) + 3600_000)
    expect(buchungen[0].gegenkonto).toBe('TG')
    expect(buchungen[0]).not.toHaveProperty('konto')
  })
  it('Sparplan: Wertpapier und geschätzte Stück aus dem letzten Wert mit Stückzahl', () => {
    const bew = (datum: number, wert: number, stueck: number | null): Bewertung =>
      ({ kennung: `W|${datum}`, wertpapier: 'W', datum, wert, stueck, kurs: null, quelle: 'hand' } as Bewertung)
    const bewertungen = [bew(tag(2026, 1, 1), 100000, 10_000_000), bew(tag(2026, 2, 15), 300000, null), bew(tag(2026, 3, 1), 99999999, 1_000_000)]
    const a = auftrag({ betrag: 10000, kategorie: 'Umbuchung', gegenkonto: 'D', wertpapier: 'W' })
    const { buchungen } = faelligeBuchungen([a], tag(2026, 2, 28) + 3600_000, bewertungen)
    // Kurs 100 € je Stück → 100 € Rate = 1 Stück; der Wert ohne Stück (15.2.) und der spätere (1.3.) zählen nicht
    expect(buchungen.map((b) => [b.wertpapier, b.stueck, b.stueckGeschaetzt])).toEqual([['W', 1_000_000, true], ['W', 1_000_000, true]])
    expect(stueckSchaetzen('W', 10000, tag(2025, 12, 1), bewertungen)).toBeNull()
    expect(faelligeBuchungen([a], tag(2026, 1, 31) + 3600_000).buchungen[0]).not.toHaveProperty('stueck')
  })
  it('Wertpapier-Wechsel wird auf eingetragene Buchungen übertragen', () => {
    const alt = auftrag({ wertpapier: 'W1' })
    const b = { ...faelligeBuchungen([alt], tag(2026, 1, 31) + 3600_000).buchungen[0] }
    const neu = aufBuchungenAnwenden(alt, { ...alt, wertpapier: 'W2' }, [b])
    expect(neu[0].wertpapier).toBe('W2')
  })
})

describe('Texte und Beträge', () => {
  it('Rhythmus', () => {
    expect(rhythmusText({ intervall: 1, einheit: 'monate' })).toBe('Monatlich')
    expect(rhythmusText({ intervall: 3, einheit: 'monate' })).toBe('Vierteljährlich')
    expect(rhythmusText({ intervall: 5, einheit: 'tage' })).toBe('Alle 5 Tage')
    expect(rhythmusText({ intervall: 1, einheit: 'tage' })).toBe('Täglich')
  })
  it('Beschreibung', () => {
    expect(beschreibung(auftrag({ endeArt: 'anzahl', anzahl: 3 }))).toBe('Monatlich ab 31.1.2026, 3 Termine – letzter am 31.3.2026.')
  })
  it('pro Monat und verbleibend', () => {
    expect(proMonat(auftrag({ betrag: 1200, einheit: 'jahre' }))).toBe(100)
    expect(proMonat(auftrag({ betrag: 1000, einheit: 'monate', intervall: 3 }))).toBe(333)
    expect(verbleibend(auftrag())).toBeNull()
    expect(verbleibend(auftrag({ endeArt: 'anzahl', anzahl: 12, gebuchtBis: tag(2026, 2, 28) }))).toBe(10)
  })
})

describe('Änderungen auf eingetragene Buchungen übertragen', () => {
  const a: Dauerauftrag = {
    kennung: 'abc', titel: 'Mite', betrag: 8000, typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '', start: 0, intervall: 1,
    einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: 0,
  }
  const b = (kennung: string, aenderung: Partial<Buchung> = {}): Buchung => ({
    kennung, titel: 'Mite', betrag: 8000, datum: 0, typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '', wiederkehrend: false,
    dauerauftragID: 'ABC', ...aenderung,
  })
  const buchungen = [b('1'), b('2'), b('3', { betrag: 85000 }), b('4', { dauerauftragID: null }), b('5', { titel: 'Hausverwaltung' })]

  it('ändert nur geänderte Felder mit altem Wert', () => {
    const neu = aufBuchungenAnwenden(a, { titel: 'Miete', betrag: 80000, typ: 'Ausgabe', kategorie: 'Miete', notiz: '' }, buchungen)
    expect(neu.map((x) => [x.kennung, x.titel, x.betrag, x.kategorie])).toEqual([
      ['1', 'Miete', 80000, 'Miete'],
      ['2', 'Miete', 80000, 'Miete'],
      ['3', 'Miete', 85000, 'Miete'],            // eigener Betrag bleibt
      ['5', 'Hausverwaltung', 80000, 'Miete'],   // eigener Name bleibt
    ])
  })

  it('ohne Änderung passiert nichts', () => {
    expect(aufBuchungenAnwenden(a, a, buchungen)).toEqual([])
  })
})
