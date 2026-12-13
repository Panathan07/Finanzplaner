import { describe, expect, it } from 'vitest'
import type { Buchung, Dauerauftrag, Kategorie } from '../daten/modelle'
import {
  beispielCSV, betragLesen, csvText, dateiName, datumLesen, farbeLesen, farbpalette, gesamtLesen,
  ImportFehler, rhythmusLesen, spalten, textAusBytes, uebernehmen, vorlageInhalt,
} from './csv'
import { buchungsKennung } from './planer'

const tag = (j: number, m: number, t: number) => new Date(j, m - 1, t).getTime()
const JETZT = tag(2026, 12, 11)
const AUFTRAG = '0A1B2C3D-4E5F-4061-8728-394A5B6C7D8E'

function buchung(teil: Partial<Buchung>): Buchung {
  return {
    kennung: 'X', titel: 'Rewe', betrag: 4320, datum: tag(2026, 11, 14), typ: 'Ausgabe',
    kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false, dauerauftragID: null, ...teil,
  }
}

const KOPF = spalten.join(';')

describe('Export', () => {
  it('Kopfzeile, BOM und CRLF wie in Swift', () => {
    const t = csvText([])
    expect(t).toBe('﻿Monat;Tag;Typ;Kategorie;Bezeichnung;Betrag;Wiederkehrend;Notiz;Dauerauftrag-ID;Konto;Gegenkonto\r\n')
  })

  it('Zeile mit Monat, Tag, Komma-Betrag', () => {
    const t = csvText([buchung({ betrag: 123456, notiz: 'x' })])
    expect(t.split('\r\n')[1]).toBe('2026-11;14;Ausgabe;Lebensmittel;Rewe;1234,56;nein;x;;;')
  })

  it('kleine Beträge und Wiederkehrend', () => {
    const t = csvText([buchung({ betrag: 5, wiederkehrend: true }), buchung({ betrag: 1200, dauerauftragID: AUFTRAG })])
    const z = t.split('\r\n')
    expect(z[1]).toContain(';0,05;ja;')
    expect(z[2]).toContain(`;12,00;ja;;${AUFTRAG}`)
  })

  it('sortiert nach Monat und Datum, einstelliger Monat mit Null', () => {
    const t = csvText([
      buchung({ titel: 'C', datum: tag(2026, 3, 2) }),
      buchung({ titel: 'A', datum: tag(2025, 12, 31) }),
      buchung({ titel: 'B', datum: tag(2026, 3, 1) }),
    ])
    const z = t.split('\r\n').slice(1, 4).map((s) => s.split(';').slice(0, 5).join(';'))
    expect(z).toEqual(['2025-12;31;Ausgabe;Lebensmittel;A', '2026-03;1;Ausgabe;Lebensmittel;B', '2026-03;2;Ausgabe;Lebensmittel;C'])
  })

  it('maskiert Semikolon, Anführungszeichen und Zeilenumbruch', () => {
    const t = csvText([buchung({ titel: 'a;b', notiz: 'er sagte "hi"\nneu' })])
    expect(t).toContain(';"a;b";43,20;nein;"er sagte ""hi""\nneu";')
  })

  it('Dateiname', () => {
    expect(dateiName(tag(2026, 1, 5))).toBe('Finanzplaner_2026-01-05.csv')
  })
})

describe('betragLesen', () => {
  it.each([
    ['12,50', 1250], ['1.234,56', 123456], ['1,234.56', 123456], ['12.50', 1250], ['-5', -500],
    ['5 €', 500], ['€ 1.000', 100000], ['-12,50 €', -1250], ['+3,1', 310], ['−7,00', -700],
    ['1.234', 123400], ['1.5', 150], ['12 EUR', 1200], ['1 234,5', 123450], ['0,005', 1], ['1.234.567,89', 123456789],
  ])('%s → %d', (text, cent) => {
    expect(betragLesen(text)).toBe(cent)
  })

  it.each(['', 'abc', '12,50,3', '1.2.3', '5-', '€', '12a', '--5'])('ungültig: „%s“', (text) => {
    expect(betragLesen(text)).toBeNull()
  })
})

describe('Datum und Rhythmus', () => {
  it('liest verschiedene Datumsformate', () => {
    expect(datumLesen('03.12.2026')).toBe(tag(2026, 12, 3))
    expect(datumLesen('3.2.2026')).toBe(tag(2026, 2, 3))
    expect(datumLesen('03.12.26', JETZT)).toBe(tag(2026, 12, 3))
    expect(datumLesen('2026-12-03')).toBe(tag(2026, 12, 3))
    expect(datumLesen('03/12/2026')).toBe(tag(2026, 12, 3))
    expect(datumLesen('03.12.2026 00:00')).toBe(tag(2026, 12, 3))
  })

  it('lehnt ungültige Daten ab', () => {
    expect(datumLesen('31.11.2026')).toBeNull()
    expect(datumLesen('29.02.2026')).toBeNull()
    expect(datumLesen('01.01.1899')).toBeNull()
    expect(datumLesen('morgen')).toBeNull()
  })

  it('liest Rhythmen', () => {
    expect(rhythmusLesen('Monatlich')).toEqual([1, 'monate'])
    expect(rhythmusLesen('Alle 2 Wochen')).toEqual([2, 'wochen'])
    expect(rhythmusLesen('14-tägig')).toEqual([2, 'wochen'])
    expect(rhythmusLesen('Vierteljährlich')).toEqual([3, 'monate'])
    expect(rhythmusLesen('Alle 10 Tage')).toEqual([10, 'tage'])
    expect(rhythmusLesen('Monatlich am 1.')).toEqual([1, 'monate'])
    expect(rhythmusLesen('manchmal')).toBeNull()
  })
})

describe('Import Buchungen', () => {
  it('Round-Trip Export → Import ergibt dieselben Buchungen', () => {
    const original: Buchung[] = [
      buchung({ titel: 'Lohn', typ: 'Einnahme', kategorie: 'Gehalt', betrag: 240000, datum: tag(2026, 11, 1), wiederkehrend: true }),
      buchung({ titel: 'Kino; mit "Anna"', kategorie: 'Freizeit', betrag: 1250, datum: tag(2026, 12, 2), notiz: 'Zeile1\nZeile2' }),
      buchung({ titel: 'Miete', kategorie: 'Miete', betrag: 85000, datum: tag(2026, 12, 3), dauerauftragID: AUFTRAG,
        kennung: buchungsKennung(AUFTRAG, tag(2026, 12, 3)) }),
    ]
    const e = gesamtLesen(csvText(original))
    expect(e.fehlerhafteZeilen).toEqual([])
    const ohneKennung = (b: Buchung) => ({ ...b, kennung: b.dauerauftragID ? b.kennung : '' })
    expect(e.buchungen.map(ohneKennung)).toEqual(original.map(ohneKennung))
    expect(e.buchungen[2].kennung).toBe(buchungsKennung(AUFTRAG, tag(2026, 12, 3)))
    expect(e.buchungen[2].wiederkehrend).toBe(false)
  })

  it('Konten und Umbuchungen per Name; unbekannte Konten landen in der Notiz', () => {
    const konten = [{ kennung: 'TG', name: 'Tagesgeld' }, { kennung: 'BARGELD', name: 'Portemonnaie' }]
    const original: Buchung[] = [
      buchung({ titel: 'Sparrate', kategorie: 'Umbuchung', betrag: 30000, datum: tag(2026, 12, 1), gegenkonto: 'TG' }),
      buchung({ titel: 'Entnahme', kategorie: 'Umbuchung', betrag: 5000, datum: tag(2026, 12, 2), konto: 'TG', gegenkonto: 'GIROKONTO' }),
      buchung({ titel: 'Bäcker', kategorie: 'Lebensmittel', betrag: 450, datum: tag(2026, 12, 3), konto: 'BARGELD' }),
      buchung({ titel: 'Zinsen', typ: 'Einnahme', kategorie: 'Gehalt', betrag: 1250, datum: tag(2026, 12, 4), konto: 'TG' }),
    ]
    const text = csvText(original, konten as never)
    expect(text.split('\r\n')[1].endsWith(';;Tagesgeld')).toBe(true)
    expect(text.split('\r\n')[2].endsWith(';Tagesgeld;Girokonto')).toBe(true)
    const e = gesamtLesen(text, { konten })
    const ohneKennung = (b: Buchung) => ({ ...b, kennung: '' })
    expect(e.buchungen.map(ohneKennung)).toEqual(original.map(ohneKennung))

    // Ohne passende Konten: normale Buchungen, Hinweis in der Notiz
    const fremd = gesamtLesen(text)
    expect(fremd.buchungen[0]).toMatchObject({ kategorie: 'Sonstiges', notiz: 'Umbuchung nach „Tagesgeld“' })
    expect(fremd.buchungen[0].gegenkonto).toBeUndefined()
    expect(fremd.buchungen[2]).toMatchObject({ notiz: 'Konto: Portemonnaie' })
    expect(fremd.buchungen[2].konto).toBeUndefined()
  })

  it('Excel-Datei mit BOM, CRLF und Feldern in Anführungszeichen', () => {
    const text = '﻿' + KOPF + '\r\n2026-12;5;Ausgabe;Lebensmittel;"Rewe; Markt";"1.234,56";nein;"sagt ""hallo""";\r\n'
    const e = gesamtLesen(text)
    expect(e.buchungen).toHaveLength(1)
    expect(e.buchungen[0]).toMatchObject({ titel: 'Rewe; Markt', betrag: 123456, notiz: 'sagt "hallo"', datum: tag(2026, 12, 5) })
  })

  it('Tabulator als Trenner (Excel „Unicode-Text“)', () => {
    const text = 'Datum\tBetrag\tBezeichnung\r\n03.12.2026\t12,50\tKino\r\n'
    const e = gesamtLesen(text)
    expect(e.buchungen[0]).toMatchObject({ datum: tag(2026, 12, 3), betrag: 1250, titel: 'Kino', typ: 'Einnahme' })
  })

  it('Komma als Trenner mit englischen Spaltennamen, Vorzeichen bestimmt den Typ', () => {
    const text = 'Datum,Amount,Name,Category\n2026-12-03,"-1,234.56",Laptop,Transport\n2026-12-04,100,Refund,\n'
    const e = gesamtLesen(text)
    expect(e.buchungen[0]).toMatchObject({ typ: 'Ausgabe', betrag: 123456, titel: 'Laptop', kategorie: 'Transport' })
    expect(e.buchungen[1]).toMatchObject({ typ: 'Einnahme', betrag: 10000, kategorie: 'Sonstiges' })
  })

  it('Spalten-Aliase und beliebige Reihenfolge', () => {
    const text = ' Amount ;Verwendungszweck;Art;DATUM;Bemerkung;Monatlich;Category\n9,99;Netflix;Ausgabe;01.12.2026;Abo;x;abos\n'
    const e = gesamtLesen(text)
    expect(e.buchungen[0]).toMatchObject({ betrag: 999, titel: 'Netflix', typ: 'Ausgabe', notiz: 'Abo',
      datum: tag(2026, 12, 1), wiederkehrend: true, kategorie: 'Abos' })
    // Wie in Swift: ohne „Betrag“/„Amount“ wird die Kopfzeile gar nicht erst erkannt
    expect(gesamtLesen('Summe;Datum\n5;01.12.2026\n').unbekannteTabellen).toBe(1)
  })

  it('Monat in anderen Formaten (12.2026, Dez 26, Dezember 2026, 01.12.2026)', () => {
    const text = KOPF + '\n12.2026;1;Ausgabe;;A;1\nDez 26;2;Ausgabe;;B;1\nDezember 2026;3;Ausgabe;;C;1\n01.12.2026;4;Ausgabe;;D;1\n12/2026;5.;Ausgabe;;E;1\n'
    const e = gesamtLesen(text)
    expect(e.fehlerhafteZeilen).toEqual([])
    expect(e.buchungen.map((b) => b.datum)).toEqual([1, 2, 3, 4, 5].map((t) => tag(2026, 12, t)))
  })

  it('unbekannte Kategorie → Sonstiges, Name in der Notiz; Groß-/Kleinschreibung egal', () => {
    const text = KOPF + '\n2026-12;1;Ausgabe;Haustier;Futter;5;nein;Katze\n2026-12;1;Ausgabe;miete;Wohnung;500;nein;\n'
    const e = gesamtLesen(text)
    expect(e.buchungen[0]).toMatchObject({ kategorie: 'Sonstiges', notiz: 'Kategorie: Haustier – Katze' })
    expect(e.buchungen[1].kategorie).toBe('Miete')
  })

  it('eigene Kategorienliste wird für die Zuordnung benutzt', () => {
    const text = KOPF + '\n2026-12;1;Ausgabe;Haustier;Futter;5;nein;\n'
    const e = gesamtLesen(text, { kategorien: [{ name: 'Haustier', typ: 'Ausgabe' }] })
    expect(e.buchungen[0]).toMatchObject({ kategorie: 'Haustier', notiz: '' })
  })

  it('fehlerhafte Zeilen werden mit Excel-Zeilennummer gezählt, Leerzeilen übersprungen', () => {
    const text = KOPF + '\n2026-11;31;Ausgabe;;A;5\n\n2026-12;1;Ausgabe;;B;abc\n2026-12;2;Ausgabe;;C;0\n2026-12;3;Ausgabe;;D;5\n'
    const e = gesamtLesen(text)
    expect(e.buchungen).toHaveLength(1)
    expect(e.fehlerhafteZeilen).toEqual([2, 4, 5])
  })

  it('wirft, wenn Pflichtspalten fehlen oder die Datei leer ist', () => {
    expect(() => gesamtLesen('Tag;Betrag\n1;5\n')).toThrow(ImportFehler)
    expect(() => gesamtLesen('')).toThrowError(/keine Daten/)
  })

  it('unbekannte Tabelle (Daten ohne Kopfzeile) wird gezählt', () => {
    const e = gesamtLesen('foo;bar\n1;2\n')
    expect(e.istLeer).toBe(true)
    expect(e.unbekannteTabellen).toBe(1)
    const e2 = gesamtLesen('irgendwas;x\n' + KOPF + '\n2026-12;1;Ausgabe;;A;5\n')
    expect(e2.unbekannteTabellen).toBe(1)
    expect(e2.buchungen).toHaveLength(1)
  })

  it('Dateiinhalt in Windows-1252 wird erkannt', () => {
    const bytes = new Uint8Array([0x4d, 0xe4, 0x72, 0x7a]) // „März“ in Windows-1252
    expect(textAusBytes(bytes)).toBe('März')
    expect(textAusBytes(new Uint8Array([0xef, 0xbb, 0xbf, 0x41]))).toBe('A')
  })
})

describe('Mehrere Tabellen', () => {
  const datei = [
    'Typ;Name;Symbol;Farbe;Position',
    'Ausgabe;Haustier;pawprint.fill;#a52;2',
    'Ausgabe;Miete;house;#007AFF;1',
    'Einnahme;Gehalt;;;',
    'Ausgabe;haustier;x;#000000;3',
    ';OhneTyp;;;',
    '',
    'Typ;Kategorie;Bezeichnung;Betrag;Rhythmus;Erster Termin;Endet;Enddatum;Anzahl;Pausiert;Eingetragen bis;Notiz;ID',
    `Ausgabe;Miete;Wohnung;850,00;Monatlich;03.01.2026;Nie;;;nein;03.12.2026;;${AUFTRAG}`,
    'Ausgabe;Abos;Netflix;13,99;Monatlich;15.03.2026;;15.02.2027;;ja;;;',
    'Ausgabe;Freizeit;Fitness;29,90;Alle 2 Wochen;05.01.2026;Nach Anzahl;;26;nein;;;',
    'Ausgabe;;Kaputt;5;irgendwann;01.01.2026;;;;;;;',
    '',
    KOPF,
    `2026-12;3;Ausgabe;Miete;Wohnung;850,00;ja;;${AUFTRAG.toLowerCase()}`,
    '2026-12;4;Ausgabe;Haustier;Futter;20;nein;;',
  ].join('\r\n')

  const e = gesamtLesen(datei, { jetzt: JETZT })

  it('erkennt alle drei Tabellen', () => {
    expect(e.kategorien).toHaveLength(3)
    expect(e.auftraege).toHaveLength(3)
    expect(e.buchungen).toHaveLength(2)
    expect(e.unbekannteTabellen).toBe(0)
    expect(e.istLeer).toBe(false)
  })

  it('Fehlerhafte Zeilen über alle Tabellen, sortiert, mit Dateizeilennummer', () => {
    expect(e.fehlerhafteZeilen).toEqual([6, 12])
  })

  it('Kategorien: nach Position sortiert, Hex-Farben normalisiert, Doppelte einmal, Symbol unverändert', () => {
    const k = e.kategorien
    expect(k.map((x) => x.name)).toEqual(['Miete', 'Haustier', 'Gehalt'])
    expect(k[1]).toMatchObject({ typ: 'Ausgabe', symbol: 'pawprint.fill', farbe: '#AA5522' })
    expect(k[0].farbe).toBe('#007AFF')
    // ohne Farbe: reihum aus der Palette (3. gelesene Kategorie → Index 2)
    expect(k[2]).toMatchObject({ typ: 'Einnahme', symbol: 'tag', farbe: farbpalette[2] })
  })

  it('Daueraufträge: Rhythmus, Ende, Pause, Eingetragen bis, Kennung', () => {
    const [miete, netflix, fitness] = e.auftraege
    expect(miete).toMatchObject({ kennung: AUFTRAG, betrag: 85000, intervall: 1, einheit: 'monate', endeArt: 'nie',
      start: tag(2026, 1, 3), gebuchtBis: tag(2026, 12, 3), pausiert: false, erstelltAm: JETZT })
    expect(netflix).toMatchObject({ endeArt: 'datum', ende: tag(2027, 2, 15), pausiert: true, anzahl: 12, kategorie: 'Abos' })
    // ohne „Eingetragen bis“: letzter Termin vor heute
    expect(netflix.gebuchtBis).toBe(tag(2026, 11, 15))
    expect(fitness).toMatchObject({ endeArt: 'anzahl', anzahl: 26, intervall: 2, einheit: 'wochen', ende: tag(2027, 1, 5) })
  })

  it('Buchung mit Dauerauftrag-ID bekommt die feste Kennung; Kategorie aus derselben Datei bekannt', () => {
    expect(e.buchungen[0]).toMatchObject({ dauerauftragID: AUFTRAG, wiederkehrend: false,
      kennung: buchungsKennung(AUFTRAG, tag(2026, 12, 3)) })
    expect(e.buchungen[1]).toMatchObject({ kategorie: 'Haustier', notiz: '' })
  })
})

describe('Farben', () => {
  it('liest Hex-Farben', () => {
    expect(farbeLesen('#007aff')).toBe('#007AFF')
    expect(farbeLesen('34C759')).toBe('#34C759')
    expect(farbeLesen('#07F')).toBe('#0077FF')
    expect(farbeLesen('blau')).toBeNull()
    expect(farbpalette[0]).toBe('#007AFF')
  })
})

describe('Übernehmen', () => {
  const vorhanden = buchung({ kennung: 'ALT', datum: tag(2026, 12, 5) + 3600_000 })
  const kat: Kategorie[] = [
    { id: 'k1', name: 'Miete', typ: 'Ausgabe', symbol: 'house', farbe: '#007AFF' },
    { id: 'k2', name: 'Gehalt', typ: 'Einnahme', symbol: 'banknote', farbe: '#34C759' },
  ]
  const auftrag: Dauerauftrag = {
    kennung: AUFTRAG, titel: 'Wohnung', betrag: 85000, typ: 'Ausgabe', kategorie: 'Miete', notiz: '', start: tag(2026, 1, 3),
    intervall: 1, einheit: 'monate', endeArt: 'nie', ende: tag(2027, 1, 3), anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: 0,
  }
  const bestand = { buchungen: [vorhanden], auftraege: [auftrag], kategorien: kat }

  it('Hinzufügen überspringt Duplikate (mengenweise) und behält den Bestand', () => {
    const text = KOPF + '\n2026-12;5;Ausgabe;Lebensmittel;REWE;43,20\n2026-12;5;Ausgabe;Lebensmittel;Rewe;43,20\n2026-12;6;Ausgabe;;Neu;1\n'
    const r = uebernehmen(bestand, gesamtLesen(text), false)
    expect(r.neueBuchungen).toBe(2)
    expect(r.doppelteBuchungen).toBe(1)
    expect(r.buchungen).toHaveLength(3)
    expect(r.buchungen[0]).toBe(vorhanden)
    expect(r.auftraege).toEqual([auftrag])
    expect(r.meldung).toBe('2 Buchung(en) importiert. 1 schon vorhanden.')
  })

  it('Ersetzen ersetzt nur die Bereiche aus der Datei', () => {
    const text = KOPF + '\n2026-12;7;Ausgabe;;Neu;1\n'
    const r = uebernehmen(bestand, gesamtLesen(text), true)
    expect(r.buchungen.map((b) => b.titel)).toEqual(['Neu'])
    expect(r.auftraege).toEqual([auftrag])
    expect(r.kategorien).toBe(kat)
  })

  it('Daueraufträge: gleiche ID oder gleicher Schlüssel gilt als vorhanden', () => {
    const text = 'Typ;Bezeichnung;Betrag;Rhythmus;Erster Termin;ID\n' +
      `Ausgabe;Anders;1;Monatlich;01.01.2026;${AUFTRAG}\nAusgabe;wohnung;850;Monatlich;03.01.2026;\nAusgabe;Neu;5;Jährlich;01.01.2026;\n`
    const r = uebernehmen(bestand, gesamtLesen(text, { jetzt: JETZT }), false)
    expect(r.neueAuftraege).toBe(1)
    expect(r.doppelteAuftraege).toBe(2)
    expect(r.auftraege.map((a) => a.titel)).toEqual(['Wohnung', 'Neu'])
  })

  it('Kategorien: Hinzufügen aktualisiert Symbol/Farbe, Ersetzen ergänzt „Sonstiges“', () => {
    const text = 'Typ;Name;Symbol;Farbe\nAusgabe;miete;building;#FF0000\nEinnahme;Bonus;gift;#00FF00\nAusgabe;Haustier;;\n'
    const e = gesamtLesen(text)
    const r = uebernehmen(bestand, e, false)
    expect(r.neueKategorien).toBe(2)
    expect(r.geaenderteKategorien).toBe(1)
    expect(r.kategorien.map((k) => k.name)).toEqual(['Miete', 'Haustier', 'Gehalt', 'Bonus'])
    expect(r.kategorien[0]).toMatchObject({ id: 'k1', name: 'Miete', symbol: 'building', farbe: '#FF0000' })
    expect(r.meldung).toBe('2 neue Kategorie(n). 1 aktualisiert.')

    const r2 = uebernehmen(bestand, e, true)
    expect(r2.kategorien.map((k) => `${k.typ}:${k.name}`)).toEqual(
      ['Ausgabe:miete', 'Ausgabe:Haustier', 'Einnahme:Bonus', 'Ausgabe:Sonstiges', 'Einnahme:Sonstiges'])
    expect(r2.buchungen).toBe(bestand.buchungen)
  })

  it('Meldung enthält fehlerhafte Zeilen', () => {
    const text = KOPF + '\n2026-12;7;Ausgabe;;Neu;1\n2026-12;7;Ausgabe;;Kaputt;x\n'
    const r = uebernehmen(bestand, gesamtLesen(text), false)
    expect(r.meldung).toBe('1 Buchung(en) importiert. 1 Zeile(n) konnten nicht gelesen werden (Zeile 3).')
  })
})

describe('Beispiel', () => {
  it('Beispiel-CSV lässt sich selbst wieder einlesen', () => {
    for (const art of ['buchungen', 'auftraege', 'kategorien'] as const) {
      const e = gesamtLesen(beispielCSV(art, JETZT), { jetzt: JETZT })
      expect(e.fehlerhafteZeilen).toEqual([])
      expect(e.istLeer).toBe(false)
    }
    const b = gesamtLesen(beispielCSV('buchungen', JETZT))
    expect(b.buchungen[0].datum).toBe(tag(2026, 11, 1))
    expect(vorlageInhalt('kategorien', JETZT).startsWith('﻿Typ;Name;Symbol;Farbe;Position\r\n')).toBe(true)
  })
})
