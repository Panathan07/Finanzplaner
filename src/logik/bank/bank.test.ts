import { describe, expect, it } from 'vitest'
import { standardKategorien } from '../kategorien'
import type { Buchung, Dauerauftrag } from '../../daten/modelle'
import { istSparkasseExport, sparkasseLesen } from './sparkasse'
import { notizFuer, persoenlichesEntfernen, titelFuer } from './bereinigen'
import { bankUebernehmen, bankVorschau } from './zuordnen'

// Erfundene Daten im Format „CSV-CAMT V2“ (alle IBANs/Namen ausgedacht)
const KOPF = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"'
const zeile = (tag: string, text: string, zweck: string, wer: string, betrag: string, info = 'Umsatz gebucht', waehrung = 'EUR') =>
  ['DE02120300000000202051', tag, tag, text, zweck, 'DE98ZZZ09999999999', 'M-2024-778812', 'E2E-REF-99812', '', '', '',
    wer, 'DE89370400440532013000', 'COBADEFFXXX', betrag, waehrung, info].map((f) => `"${f}"`).join(';')

const CSV = [
  KOPF,
  zeile('03.11.26', 'KARTENZAHLUNG', '2026-11-03T18:22:10 Karte1 2028-12 Folgenr. 004 Verfalld. 2812', 'REWE Markt GmbH//Berlin/DE', '-45,67'),
  zeile('05.11.26', 'FOLGELASTSCHRIFT', '1041234567890/PP.1234.PP/. Spotify AB, Ihr Einkauf bei Spotify AB', 'PayPal Europe S.a.r.l. et Cie S.C.A', '-10,99'),
  zeile('06.11.26', 'LASTSCHRIFT', 'Abschlag Strom 11/2026 Vertragskonto 400123456789 Kd.Nr. 77123', 'STADTWERKE MUSTERSTADT', '-62,00'),
  zeile('10.11.26', 'GUTSCHR. UEBERWEISUNG', 'Pizza Abend danke!', 'Anna Beispiel', '15,00'),
  zeile('15.11.26', 'BARGELDAUSZAHLUNG', '2026-11-15T10:12 Karte1 2028-12 GA Sparkasse', '', '-50,00'),
  zeile('28.11.26', 'LOHN GEHALT', 'Lohn/Gehalt 11/2026 Personalnr. 4711', 'Muster Software GmbH', '2.450,00'),
  zeile('30.11.26', 'ENTGELTABSCHLUSS', 'Entgeltabrechnung siehe Anlage', '', '-4,95'),
  zeile('01.12.26', 'DAUERAUFTRAG', 'Miete Dezember', 'Hausverwaltung Nord GmbH', '-850,00'),
  zeile('02.12.26', 'KARTENZAHLUNG', '2026-12-02T09:00 Karte1 2028-12', 'Baeckerei Schmidt', '-3,20', 'Umsatz vorgemerkt'),
  zeile('04.12.26', 'KARTENZAHLUNG', 'Hotel', 'Hotel Bella Vista', '-120,00', 'Umsatz gebucht', 'CHF'),
].join('\r\n')

const jetzt = new Date(2026, 11, 13).getTime()
const tag = (d: number, m: number) => new Date(2026, m - 1, d).getTime()

/** Alles, was nach persönlichen Daten aussieht */
const PERSOENLICH = [/DE\d{2}\s?\d{4}/, /COBADEFF/, /ZZZ/, /M-2024/, /E2E/, /\d{6,}/, /PP\.\d+/, /Karte1/, /Folgenr/, /Verfalld/, /\d{2}:\d{2}/]

describe('Sparkasse-Export lesen', () => {
  it('erkennt das Format und liest gebuchte Euro-Umsätze', () => {
    expect(istSparkasseExport(CSV)).toBe(true)
    expect(istSparkasseExport('Monat;Tag;Betrag\n2026-11;3;5')).toBe(false)
    const d = sparkasseLesen(CSV, jetzt)
    expect(d.format).toBe('CAMT')
    expect(d.umsaetze).toHaveLength(8)
    expect(d.vorgemerkt).toBe(1)
    expect(d.fremdwaehrung).toBe(1)
    expect(d.umsaetze[0]).toMatchObject({ betrag: -4567, datum: tag(3, 11) })
    expect(d.umsaetze[5].betrag).toBe(245000)
  })

  it('liest auch CSV-MT940', () => {
    const mt = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer";"BLZ";"Betrag";"Waehrung";"Info"\n'
      + '"0000202051";"03.11.26";"03.11.26";"LASTSCHRIFT";"Beitrag";"Fitnessclub";"1234567890";"12030000";"-29,90";"EUR";"Umsatz gebucht"'
    const d = sparkasseLesen(mt, jetzt)
    expect(d.format).toBe('MT940')
    expect(d.umsaetze[0]).toMatchObject({ betrag: -2990, gegenseite: 'Fitnessclub' })
  })
})

describe('Bereinigen', () => {
  it('entfernt persönliche Daten', () => {
    const t = persoenlichesEntfernen('EREF+E2E-REF-99812 MREF+M-2024-778812 CRED+DE98ZZZ09999999999 SVWZ+Rechnung Dezember IBAN: DE89 3704 0044 0532 0130 00 BIC: COBADEFFXXX Kd.Nr. 77123')
    expect(t).toBe('Rechnung Dezember')
  })

  it('macht kurze Bezeichnungen und behält Namen von Personen', () => {
    expect(titelFuer({ gegenseite: 'REWE Markt GmbH//Berlin/DE', zweck: '', buchungstext: '' })).toBe('REWE')
    expect(titelFuer({ gegenseite: 'PayPal Europe S.a.r.l. et Cie S.C.A', zweck: '1041234567890/PP.1234.PP/. Spotify AB, Ihr Einkauf bei Spotify AB', buchungstext: '' })).toBe('Spotify')
    expect(titelFuer({ gegenseite: 'STADTWERKE MUSTERSTADT', zweck: '', buchungstext: '' })).toBe('Stadtwerke Musterstadt')
    expect(titelFuer({ gegenseite: 'Anna Beispiel', zweck: '', buchungstext: '' })).toBe('Anna Beispiel')
    expect(titelFuer({ gegenseite: '', zweck: 'GA Sparkasse', buchungstext: 'BARGELDAUSZAHLUNG' })).toBe('Bargeld')
    expect(titelFuer({ gegenseite: '', zweck: 'Entgeltabrechnung siehe Anlage', buchungstext: 'ENTGELTABSCHLUSS' })).toBe('Kontoführung')
  })

  it('behält in der Notiz nur den Kerninhalt', () => {
    expect(notizFuer('1041234567890/PP.1234.PP/. Spotify AB, Ihr Einkauf bei Spotify AB', 'Spotify')).toBe('')
    expect(notizFuer('Abschlag Strom 11/2026 Vertragskonto 400123456789 Kd.Nr. 77123', 'Stadtwerke Musterstadt')).toBe('Abschlag Strom')
    expect(notizFuer('Pizza Abend danke!', 'Anna Beispiel')).toBe('Pizza Abend')
    expect(notizFuer('2026-11-03T18:22:10 Karte1 2028-12 Folgenr. 004 Verfalld. 2812', 'REWE')).toBe('')
    expect(notizFuer('Tanken Shell Station 12', 'Shell')).toBe('Tanken Station 12')
  })
})

describe('Vorschau und Übernehmen', () => {
  const kategorien = standardKategorien()

  it('ordnet Kategorien zu und legt Standard-Kategorien vorab an', () => {
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt)
    expect(v.neueKategorien.map((k) => k.name)).toEqual(['Bargeld', 'Steuern & Gebühren', 'Nebenkosten', 'Handy & Internet', 'Restaurant', 'Drogerie', 'Zinsen & Dividenden'])
    const k = Object.fromEntries(v.posten.map((p) => [p.buchung.titel, p.buchung.kategorie]))
    expect(k).toMatchObject({
      REWE: 'Lebensmittel',
      Spotify: 'Abos',
      'Stadtwerke Musterstadt': 'Nebenkosten',
      Bargeld: 'Bargeld',
      'Muster Software': 'Gehalt',
      'Kontoführung': 'Steuern & Gebühren',
      'Hausverwaltung Nord': 'Miete',
      'Anna Beispiel': 'Sonstiges',
    })
    expect(v.posten.find((p) => p.buchung.titel === 'Anna Beispiel')).toMatchObject({ sicherheit: 'pruefen', buchung: { typ: 'Einnahme', notiz: 'Pizza Abend' } })
  })

  it('speichert keine persönlichen Daten', () => {
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt)
    for (const p of v.posten) {
      const alles = `${p.buchung.titel} ${p.buchung.notiz}`
      for (const muster of PERSOENLICH) expect(alles, alles).not.toMatch(muster)
    }
  })

  it('erkennt Doppelte und Daueraufträge', () => {
    const datei = sparkasseLesen(CSV, jetzt)
    const erst = bankVorschau(datei, { buchungen: [], auftraege: [], kategorien }, jetzt)
    const nach = bankUebernehmen({ buchungen: [], auftraege: [], kategorien }, erst, erst.posten)
    expect(nach.neueBuchungen).toBe(8)
    // Derselbe Export noch einmal → nichts Neues
    const nochmal = bankVorschau(datei, { buchungen: nach.buchungen, auftraege: [], kategorien: nach.kategorien }, jetzt)
    expect(nochmal.posten.every((p) => p.status === 'doppelt' && !p.aktiv)).toBe(true)
    expect(nochmal.neueKategorien).toHaveLength(0)

    // Miete kommt vom Dauerauftrag (am 1. eingetragen, Bank bucht am 1.) – Supermarkt von Hand eingetragen
    const auftrag = { kennung: 'A1', titel: 'Miete' } as Dauerauftrag
    const vorhanden: Buchung[] = [
      { kennung: 'b1', titel: 'Miete', betrag: 85000, datum: tag(30, 11), typ: 'Ausgabe', kategorie: 'Miete', notiz: '', wiederkehrend: false, dauerauftragID: 'A1' },
      { kennung: 'b2', titel: 'Supermarkt', betrag: 4567, datum: tag(3, 11), typ: 'Ausgabe', kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false, dauerauftragID: null },
    ]
    const v = bankVorschau(datei, { buchungen: vorhanden, auftraege: [auftrag], kategorien }, jetzt)
    expect(v.posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')).toMatchObject({ status: 'dauerauftrag', aktiv: false })
    expect(v.posten.find((p) => p.buchung.titel === 'REWE')).toMatchObject({ status: 'aehnlich', aktiv: false })
    expect(v.posten.filter((p) => p.aktiv)).toHaveLength(6)
  })

  it('lernt aus früheren Buchungen', () => {
    const frueher: Buchung[] = [
      { kennung: 'x', titel: 'Anna Beispiel', betrag: 1000, datum: tag(1, 10), typ: 'Einnahme', kategorie: 'Geschenk', notiz: '', wiederkehrend: false, dauerauftragID: null },
    ]
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), { buchungen: frueher, auftraege: [], kategorien }, jetzt)
    expect(v.posten.find((p) => p.buchung.titel === 'Anna Beispiel')).toMatchObject({ sicherheit: 'sicher', buchung: { kategorie: 'Geschenk' } })
  })
})
