import { describe, expect, it } from 'vitest'
import { standardKategorien } from '../kategorien'
import { GIROKONTO, type Buchung, type Dauerauftrag, type Konto } from '../../daten/modelle'
import { neuesKonto } from '../konten'
import { erkennungMerken, kontenErkennen } from './erkennung'
import { betraegeInCent, istSparkasseExport, sparkasseLesen } from './sparkasse'
import { bezeichnungFuer, notizFuer, persoenlichesEntfernen, titelFuer } from './bereinigen'
import {
  aboMoeglich, auftragZuordnen, bankUebernehmen, bankVorschau, neuenAuftragSetzen, passendeAuftraege, rhythmusSchaetzen,
  auszuege, bankStandardErgaenzen, kategorieFuer, namenGelernt, startWahl, titelSetzen, umbuchungSetzen, umbuchungsZiele, type KontoKontext,
} from './zuordnen'
import { faelligeBuchungen } from '../planer'
import { normalisiert, verlaufAus } from '../vorschlag'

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

  it('erkennt Beträge in Cent (auch mit Spalte „Kategorie“)', () => {
    const kopf = KOPF + ';"Kategorie"'
    const mit = (betrag: string) => zeile('03.11.26', 'LASTSCHRIFT', 'Einkauf', 'Supermarkt', betrag) + ';"Lebensmittel"'
    const cent = sparkasseLesen([kopf, mit('-4567'), mit('245000'), mit('-350')].join('\n'), jetzt)
    expect(cent.inCent).toBe(true)
    expect(cent.umsaetze.map((u) => u.betrag)).toEqual([-4567, 245000, -350])
    // Euro-Datei bleibt Euro – auch mit einzelnen ganzen Beträgen
    const euro = sparkasseLesen([kopf, mit('-45,67'), mit('-12'), mit('2.450,00')].join('\n'), jetzt)
    expect(euro.inCent).toBe(false)
    expect(euro.umsaetze.map((u) => u.betrag)).toEqual([-4567, -1200, 245000])
    expect(betraegeInCent(['', '-12 EUR', '+300'])).toBe(true)
    expect(betraegeInCent(['', ''])).toBe(false)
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

  it('Kartenzahlung ohne Namen, nur Nummern: „Kartenzahlung“ statt eines Buchstabenrests wie „MO“', () => {
    const nurNummern = { gegenseite: '', zweck: '000123456789 MO 4711 0815', buchungstext: 'KARTENZAHLUNG' }
    expect(bezeichnungFuer(nurNummern)).toEqual({ titel: 'Kartenzahlung', firma: null, allgemein: true })
    expect(titelFuer({ gegenseite: '12345678 MO', zweck: '2026-12-02T09:00 Debitk.1 2028-12', buchungstext: 'KARTENZAHLUNG' })).toBe('Kartenzahlung')
    expect(titelFuer({ gegenseite: '', zweck: '', buchungstext: '' })).toBe('Bankumsatz')
    // kurze Namen ohne Ziffern bleiben, ebenso Namen mit Nummer dahinter
    expect(titelFuer({ gegenseite: 'BP', zweck: '', buchungstext: 'KARTENZAHLUNG' })).toBe('BP')
    expect(titelFuer({ gegenseite: 'Tankstelle Nord 12345678//Potsdam/DE', zweck: '', buchungstext: 'KARTENZAHLUNG' })).toBe('Tankstelle Nord')
    expect(bezeichnungFuer({ gegenseite: 'REWE Markt GmbH//Berlin/DE', zweck: '', buchungstext: 'KARTENZAHLUNG' }).allgemein).toBeUndefined()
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
      const alles = `${p.buchung.titel} ${p.buchung.notiz} ${p.buchung.bankName}`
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

  it('Kartenzahlungen ohne Namen: zum Prüfen, ohne gelernte Kategorie und ohne gemeinsame Umbenennung', () => {
    const datei = sparkasseLesen([
      KOPF,
      zeile('01.12.26', 'KARTENZAHLUNG', '000123456789 MO 4711', '', '-12,30'),
      zeile('02.12.26', 'KARTENZAHLUNG', '000987654321 MO 0815', '', '-45,00'),
    ].join('\r\n'), jetzt)
    // Früher als „Kartenzahlung“ eingetragen und kategorisiert – darf nicht auf alle namenlosen übertragen werden
    const frueher: Buchung[] = [
      { kennung: 'x', titel: 'Kartenzahlung', betrag: 999, datum: tag(1, 10), typ: 'Ausgabe', kategorie: 'Restaurant', notiz: '', wiederkehrend: false, dauerauftragID: null },
    ]
    const v = bankVorschau(datei, { buchungen: frueher, auftraege: [], kategorien }, jetzt)
    expect(v.posten.map((p) => [p.buchung.titel, p.buchung.kategorie, p.sicherheit, p.buchung.bankName ?? null])).toEqual([
      ['Kartenzahlung', 'Sonstiges', 'pruefen', null],
      ['Kartenzahlung', 'Sonstiges', 'pruefen', null],
    ])
    // Eine umbenennen ändert nur diese
    const neu = titelSetzen(v.posten, v.posten[0].nr, 'Bäckerei')
    expect(neu.map((p) => p.buchung.titel)).toEqual(['Bäckerei', 'Kartenzahlung'])
  })
})

describe('Daueraufträge beim Bank-Import', () => {
  const kategorien = standardKategorien()
  const auftrag = (kennung: string, titel: string, betrag: number, kategorie: string, start: number): Dauerauftrag => ({
    kennung, titel, betrag, typ: 'Ausgabe', kategorie, notiz: '', start, intervall: 1, einheit: 'monate', endeArt: 'nie',
    ende: start, anzahl: 12, pausiert: false, gebuchtBis: null, erstelltAm: start,
  })
  /** Bestand mit allen fälligen Buchungen der Aufträge bis zum Stichtag */
  const mitTerminen = (auftraege: Dauerauftrag[], bis: number) => {
    const f = faelligeBuchungen(auftraege, bis)
    const neu = auftraege.map((a) => f.auftraege.find((x) => x.kennung === a.kennung) ?? a)
    return { buchungen: f.buchungen, auftraege: neu, kategorien }
  }

  it('passt den Betrag an, wenn nur er vom Dauerauftrag abweicht', () => {
    // Miete 830 € seit Oktober, die Bank bucht am 1.12. 850 €
    const bestand = mitTerminen([auftrag('M', 'Miete', 83000, 'Miete', tag(1, 10))], tag(13, 12))
    expect(bestand.buchungen).toHaveLength(3)
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), bestand, jetzt)
    const miete = v.posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')!
    expect(miete).toMatchObject({ status: 'betrag', aktiv: true, bezug: { kennung: 'M', betragAlt: 83000, anpassen: true } })

    const u = bankUebernehmen(bestand, v, v.posten)
    expect(u.angepassteAuftraege).toBe(1)
    expect(u.ersetzteBuchungen).toBe(1)
    expect(u.auftraege.find((a) => a.kennung === 'M')!.betrag).toBe(85000)
    const dez = u.buchungen.filter((b) => b.dauerauftragID === 'M' && b.datum >= tag(1, 12))
    expect(dez).toHaveLength(1)   // ersetzt, nicht doppelt
    expect(dez[0].betrag).toBe(85000)
    // frühere Monate bleiben beim alten Betrag
    expect(u.buchungen.find((b) => b.dauerauftragID === 'M' && b.datum === tag(1, 11))!.betrag).toBe(83000)
  })

  it('erlaubt eine Abweichung um die Hälfte oder bis 40 €', () => {
    const erkannt = (alt: number) => {
      const bestand = mitTerminen([auftrag('M', 'Miete', alt, 'Miete', tag(1, 10))], tag(13, 12))
      return bankVorschau(sparkasseLesen(CSV, jetzt), bestand, jetzt).posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')!.status
    }
    expect(erkannt(45000)).toBe('betrag')       // 850 € ist weniger als das Doppelte
    expect(erkannt(40000)).toBe('neu')          // mehr als das Doppelte und mehr als 40 € Unterschied
    expect(erkannt(180000)).toBe('neu')         // weniger als die Hälfte
    // kleiner Betrag: Abo von 4,99 € auf 10,99 € (mehr als das Doppelte, aber nur 6 € Unterschied)
    const abo = mitTerminen([auftrag('S', 'Spotify', 499, 'Abos', tag(5, 10))], tag(13, 12))
    expect(bankVorschau(sparkasseLesen(CSV, jetzt), abo, jetzt).posten.find((p) => p.buchung.titel === 'Spotify')!.status).toBe('betrag')
  })

  it('erkennt Abbuchungen bis zu einem halben Monat nach dem Termin, wenn Name oder Kategorie passen', () => {
    const bestand = mitTerminen([auftrag('M', 'Miete', 85000, 'Miete', tag(20, 9))], tag(13, 12))
    // Termin am 20.11., Bank bucht am 1.12. (11 Tage später) – gleicher Betrag
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), bestand, jetzt)
    expect(v.posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')).toMatchObject({ status: 'dauerauftrag', aktiv: false })
    // anderer Betrag: ebenfalls erkannt
    const teurer = mitTerminen([auftrag('M', 'Miete', 83000, 'Miete', tag(20, 9))], tag(13, 12))
    expect(bankVorschau(sparkasseLesen(CSV, jetzt), teurer, jetzt).posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')!.status).toBe('betrag')
    // passt weder Name noch Kategorie: nur bis 5 Tage
    const fremd = mitTerminen([auftrag('X', 'Sparplan', 85000, 'Sonstiges', tag(20, 9))], tag(13, 12))
    expect(bankVorschau(sparkasseLesen(CSV, jetzt), fremd, jetzt).posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')!.status).toBe('neu')
    // mehr als ein halber Monat: nicht erkannt
    const weit = mitTerminen([auftrag('M', 'Miete', 85000, 'Miete', tag(14, 9))], tag(13, 12))
    expect(bankVorschau(sparkasseLesen(CSV, jetzt), weit, jetzt).posten.find((p) => p.buchung.titel === 'Hausverwaltung Nord')!.status).toBe('neu')
  })

  it('Anpassen lässt sich abwählen', () => {
    const bestand = mitTerminen([auftrag('M', 'Miete', 83000, 'Miete', tag(1, 10))], tag(13, 12))
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), bestand, jetzt)
    const posten = v.posten.map((p) => (p.bezug ? { ...p, bezug: { ...p.bezug, anpassen: false } } : p))
    const u = bankUebernehmen(bestand, v, posten)
    expect(u.auftraege[0].betrag).toBe(83000)
    expect(u.buchungen.find((b) => b.dauerauftragID === 'M' && b.datum === tag(1, 12))!.betrag).toBe(85000)
  })

  it('ordnet von Hand einem Dauerauftrag mit passender Kategorie zu', () => {
    // Strom-Abschlag alle 2 Monate am 20. – 17 Tage weg, zu weit für die automatische Erkennung
    const bestand = mitTerminen([{ ...auftrag('S', 'Strom', 6000, 'Nebenkosten', tag(20, 8)), intervall: 2 }], tag(13, 12))
    const v = bankVorschau(sparkasseLesen(CSV, jetzt), bestand, jetzt)
    const strom = v.posten.find((p) => p.buchung.titel === 'Stadtwerke Musterstadt')!
    expect(strom.status).toBe('neu')
    expect(passendeAuftraege(v, strom).map((a) => a.kennung)).toEqual(['S'])
    expect(passendeAuftraege(v, v.posten.find((p) => p.buchung.titel === 'REWE')!)).toEqual([])

    const posten = auftragZuordnen(v, v.posten, strom.nr, 'S')
    const z = posten.find((p) => p.nr === strom.nr)!
    expect(z.bezug).toMatchObject({ kennung: 'S', anpassen: true, automatisch: false })
    expect(z.bezug!.ersetzt).not.toBeNull()   // Termin am 20.10. liegt im halben Abstand (1 Monat)
    const u = bankUebernehmen(bestand, v, posten)
    const strombuchungen = u.buchungen.filter((b) => b.dauerauftragID === 'S')
    expect(strombuchungen).toHaveLength(2)   // Termin am 20.10. ersetzt
    expect(strombuchungen.map((b) => [b.datum, b.betrag])).toEqual([[tag(20, 8), 6000], [tag(6, 11), 6200]])
    expect(u.auftraege[0].betrag).toBe(6200)
    // Lösen geht auch
    expect(auftragZuordnen(v, posten, strom.nr, null).find((p) => p.nr === strom.nr)!.bezug).toBeNull()
  })

  it('legt für ein Abo einen neuen Dauerauftrag an', () => {
    const zweimal = CSV + '\r\n' + zeile('05.10.26', 'FOLGELASTSCHRIFT', '1041234567000/PP.1234.PP/. Spotify AB, Ihr Einkauf bei Spotify AB', 'PayPal Europe S.a.r.l. et Cie S.C.A', '-10,99')
    const bestand = { buchungen: [], auftraege: [], kategorien }
    const v = bankVorschau(sparkasseLesen(zweimal, jetzt), bestand, jetzt)
    const spotify = v.posten.filter((p) => p.buchung.titel === 'Spotify')
    expect(spotify).toHaveLength(2)
    expect(aboMoeglich(v, spotify[0])).toBe(true)
    expect(aboMoeglich(v, v.posten.find((p) => p.buchung.titel === 'REWE')!)).toBe(false)

    const posten = neuenAuftragSetzen(v, v.posten, spotify[1].nr, 'schaetzen')
    expect(posten.filter((p) => p.neuerAuftrag)).toHaveLength(2)
    expect(posten.find((p) => p.neuerAuftrag)!.neuerAuftrag).toEqual({ intervall: 1, einheit: 'monate' })
    const u = bankUebernehmen(bestand, v, posten, true, jetzt)
    expect(u.neueAuftraege).toBe(1)
    const a = u.auftraege[0]
    expect(a).toMatchObject({ titel: 'Spotify', betrag: 1099, kategorie: 'Abos', start: tag(5, 10), gebuchtBis: tag(5, 11) })
    expect(u.buchungen.filter((b) => b.dauerauftragID === a.kennung)).toHaveLength(2)
    // Der Planer trägt danach nur den Dezember nach
    expect(faelligeBuchungen(u.auftraege, jetzt).buchungen.map((b) => b.datum)).toEqual([tag(5, 12)])

    // Eigener Rhythmus
    const jaehrlich = neuenAuftragSetzen(v, v.posten, spotify[0].nr, { intervall: 1, einheit: 'jahre' })
    expect(jaehrlich.find((p) => p.nr === spotify[1].nr)!.neuerAuftrag).toEqual({ intervall: 1, einheit: 'jahre' })
  })

  it('schätzt den Rhythmus', () => {
    expect(rhythmusSchaetzen([tag(1, 1), tag(8, 1), tag(15, 1)])).toEqual({ intervall: 1, einheit: 'wochen' })
    expect(rhythmusSchaetzen([tag(1, 1), tag(1, 4), tag(1, 7)])).toEqual({ intervall: 3, einheit: 'monate' })
    expect(rhythmusSchaetzen([tag(1, 1)])).toEqual({ intervall: 1, einheit: 'monate' })
  })
})

// MARK: - Konten und Umbuchungen (erfundene Nummern)

const GIRO_NR = 'DE02120300000000202051'
const TG_NR = 'DE44500105175407324931'
const FREMD_NR = 'DE89370400440532013000'
const umsatz = (konto: string, tag: string, text: string, zweck: string, wer: string, betrag: string, gegen: string) =>
  [konto, tag, tag, text, zweck, '', '', '', '', '', '', wer, gegen, '', betrag, 'EUR', 'Umsatz gebucht'].map((f) => `"${f}"`).join(';')

describe('Konten beim Import', () => {
  const kategorien = standardKategorien()
  const tg: Konto = { ...neuesKonto('tagesgeld', 'Tagesgeld', 0), kennung: 'TG' }
  const bar: Konto = neuesKonto('bar', undefined, 0)
  const giro: Konto = neuesKonto('giro', undefined, 0)
  const ctx = (konten: Konto[]): KontoKontext => ({
    konten,
    kontoVon: (u) => (u.auftragskonto === TG_NR ? 'TG' : GIROKONTO),
    eigene: new Map([[GIRO_NR, GIROKONTO], [TG_NR, 'TG']]),
  })
  const DATEI = [
    KOPF,
    umsatz(GIRO_NR, '01.12.26', 'UEBERWEISUNG', 'Sparen Dezember', 'Max Beispiel', '-300,00', TG_NR),
    umsatz(TG_NR, '02.12.26', 'GUTSCHR. UEBERWEISUNG', 'Sparen Dezember', 'Max Beispiel', '300,00', GIRO_NR),
    umsatz(TG_NR, '05.12.26', 'ABSCHLUSS', 'Zinsen', '', '12,50', ''),
    umsatz(GIRO_NR, '06.12.26', 'BARGELDAUSZAHLUNG', 'GA Sparkasse', '', '-50,00', ''),
    umsatz(GIRO_NR, '07.12.26', 'KARTENZAHLUNG', 'Einkauf', 'REWE Markt', '-20,00', FREMD_NR),
  ].join('\r\n')

  it('liest die Kontonummern nur in den Speicher', () => {
    const d = sparkasseLesen(DATEI, jetzt)
    expect(d.umsaetze[0]).toMatchObject({ auftragskonto: GIRO_NR, gegenkonto: TG_NR })
  })

  it('erkennt Umbuchungen, Gegenbuchung, Zinsen aufs Tagesgeld und Abhebung', () => {
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt, ctx([giro, tg, bar]))
    const [spar, gegen, zinsen, abheben, rewe] = v.posten
    expect(spar.buchung).toMatchObject({ typ: 'Ausgabe', kategorie: 'Umbuchung', gegenkonto: 'TG', betrag: 30000 })
    expect(spar.buchung.konto).toBeUndefined()
    expect(spar).toMatchObject({ status: 'neu', aktiv: true, sicherheit: 'sicher' })
    expect(gegen).toMatchObject({ status: 'doppelt', aktiv: false, konto: 'TG' })
    expect(zinsen.buchung).toMatchObject({ titel: 'Zinsen', typ: 'Einnahme', kategorie: 'Zinsen & Dividenden', konto: 'TG' })
    expect(zinsen.buchung.gegenkonto).toBeUndefined()
    expect(abheben.buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'BARGELD' })
    expect(rewe.buchung).toMatchObject({ typ: 'Ausgabe', kategorie: 'Lebensmittel' })
    // Kontonummern stecken nirgends in den Buchungen
    expect(JSON.stringify(v.posten.map((p) => p.buchung))).not.toMatch(/DE\d{20}/)

    // Übernehmen → Umbuchung und Zinsen landen auf den richtigen Konten
    const u = bankUebernehmen({ buchungen: [], auftraege: [], kategorien }, v, v.posten)
    expect(u.buchungen.filter((b) => b.kategorie === 'Umbuchung').map((b) => b.gegenkonto).sort()).toEqual(['BARGELD', 'TG'])
    // Nochmal importieren: alles schon da (auch die Gegenbuchung im Tagesgeld)
    const nochmal = bankVorschau(sparkasseLesen(DATEI, jetzt), { buchungen: u.buchungen, auftraege: [], kategorien: u.kategorien }, jetzt, ctx([giro, tg, bar]))
    expect(nochmal.posten.map((p) => p.status)).toEqual(['doppelt', 'doppelt', 'doppelt', 'doppelt', 'doppelt'])
    // schon eingetragene Umbuchungen erscheinen auch als Umbuchung
    expect(nochmal.posten[0].buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'TG' })
    expect(nochmal.posten[1].buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'TG' })
  })

  it('Umbuchung von Hand setzen und zurücknehmen', () => {
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt, ctx([giro, tg]))
    // ohne Bargeld-Konto bleibt die Abhebung eine Ausgabe
    expect(v.posten[3].buchung.kategorie).toBe('Bargeld')
    expect(umbuchungsZiele(v, v.posten[4]).map((k) => k.kennung)).toEqual(['TG'])
    const an = umbuchungSetzen(v.posten, 4, 'TG')
    expect(an[4].buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'TG', typ: 'Ausgabe' })
    const aus = umbuchungSetzen(an, 4, null)
    expect(aus[4].buchung).toMatchObject({ kategorie: 'Lebensmittel', typ: 'Ausgabe' })
    expect(aus[4].buchung.gegenkonto).toBeUndefined()
  })

  it('Sparrate per Dauerauftrag schon eingetragen; gelernte Umbuchung', () => {
    const sparrate: Buchung = {
      kennung: 'S1', titel: 'Sparrate', betrag: 30000, datum: tag(1, 12), typ: 'Ausgabe', kategorie: 'Umbuchung', notiz: '',
      wiederkehrend: false, dauerauftragID: 'A1', gegenkonto: 'TG',
    }
    // Bezeichnung so, wie der Import sie bereinigt
    const titel = bankVorschau(sparkasseLesen(DATEI, jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt, ctx([giro, tg])).posten[4].buchung.titel
    const frueher: Buchung = { ...sparrate, kennung: 'F1', titel, datum: tag(1, 10), dauerauftragID: null, betrag: 999 }
    const auftrag = { kennung: 'A1', titel: 'Sparrate', typ: 'Ausgabe', kategorie: 'Umbuchung', gegenkonto: 'TG', intervall: 1, einheit: 'monate' } as Dauerauftrag
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), { buchungen: [sparrate, frueher], auftraege: [auftrag], kategorien }, jetzt, ctx([giro, tg]))
    // Giro-Seite: vom Dauerauftrag eingetragen; Tagesgeld-Seite: dieselbe Umbuchung → ebenfalls schon da
    expect(v.posten[0].status).toBe('dauerauftrag')
    expect(v.posten[1].status).toBe('dauerauftrag')
    // Der Händler wurde früher als Umbuchung aufs Tagesgeld eingetragen → wieder so vorgeschlagen
    expect(v.posten[4].buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'TG' })
    expect(v.posten[4].umbuchungGrund).toBe('wie bei früheren Umbuchungen')
  })

  it('merkt sich Kontonummern nur als gesalzenen Hash und erkennt sie wieder', async () => {
    const mitNr = await erkennungMerken(tg, TG_NR)
    expect(mitNr.erkennung).toHaveLength(1)
    expect(JSON.stringify(mitNr)).not.toContain('5407324931')
    // zweimal dieselbe Nummer → kein zweiter Eintrag
    expect((await erkennungMerken(mitNr, ` ${TG_NR.toLowerCase()} `)).erkennung).toHaveLength(1)
    const treffer = await kontenErkennen([GIRO_NR, TG_NR, FREMD_NR, ''], [giro, mitNr])
    expect([...treffer]).toEqual([[TG_NR, 'TG']])
  })
})

describe('Konten der Datei', () => {
  const datei = (nummern: string[]) => ({ format: 'CAMT' as const, vorgemerkt: 0, fremdwaehrung: 0, fehlerhafteZeilen: [], inCent: false,
    umsaetze: nummern.map((n) => ({ datum: 0, betrag: -100, gegenseite: '', zweck: '', buchungstext: '', auftragskonto: n })) })

  it('gruppiert nach Auftragskonto und wählt vor', () => {
    const liste = auszuege(datei(['A', 'B', 'A', 'A', 'C']), new Map([['C', 'TG']]))
    expect(liste).toEqual([
      { nummer: 'A', anzahl: 3, erkannt: null }, { nummer: 'B', anzahl: 1, erkannt: null }, { nummer: 'C', anzahl: 1, erkannt: 'TG' },
    ])
    expect([...startWahl(liste, [])]).toEqual([['A', GIROKONTO], ['B', null], ['C', 'TG']])
    // Girokonto hat schon eine Nummer, die hier nicht vorkommt → unbekannte Konten sind neu
    const giro = { ...neuesKonto('giro', undefined, 0), erkennung: [{ salz: 's', wert: 'w' }] }
    expect([...startWahl(liste, [giro])]).toEqual([['A', null], ['B', null], ['C', 'TG']])
    // ohne Nummern in der Datei: alles Girokonto
    expect([...startWahl(auszuege(datei(['', '']), new Map()), [giro])]).toEqual([['', GIROKONTO]])
  })
})

describe('Bezeichnung: Geschäft statt Betreiberfirma', () => {
  const karte = (gegenseite: string, zweck: string) => bezeichnungFuer({ gegenseite, zweck, buchungstext: 'KARTENZAHLUNG' })

  it('nimmt den Geschäftsnamen hinter dem Kassensystem', () => {
    expect(karte('SumUp .Bella Italia//Berlin/DE', '').titel).toBe('Bella Italia')
    expect(karte('SQ *CAFE MOHN', '').titel).toBe('Cafe Mohn')
    expect(karte('ZTL*Kiosk am Park', '').titel).toBe('Kiosk am Park')
  })

  it('nimmt das Geschäft vor dem Inhaber', () => {
    expect(karte('Trattoria Roma Inh. Mario Beispiel', '').titel).toBe('Trattoria Roma')
    expect(karte('Café Sonne Inhaberin Erika Muster//Potsdam/DE', '').titel).toBe('Café Sonne')
  })

  it('holt bei Kartenzahlung an eine Betreiberfirma den Namen aus dem Verwendungszweck', () => {
    expect(karte('Mueller Gastro GmbH//Berlin/DE', '2026-11-03T19:22 Karte1 2028-12 Osteria Nova//Berlin/DE'))
      .toEqual({ titel: 'Osteria Nova', firma: 'Mueller Gastro' })
    // nichts Brauchbares im Zweck → Firma bleibt
    expect(karte('Mueller Gastro GmbH', '2026-11-03T19:22 Karte1 2028-12 Folgenr. 004')).toEqual({ titel: 'Mueller Gastro', firma: null })
    // Marken bleiben Marken
    expect(karte('REWE Markt GmbH//Berlin/DE', 'Osteria Nova').titel).toBe('REWE')
  })

  it('lässt Lastschriften und Personen wie bisher', () => {
    const last = bezeichnungFuer({ gegenseite: 'Stadtwerke Musterstadt GmbH', zweck: 'Abschlag Strom Dezember', buchungstext: 'LASTSCHRIFT' })
    expect(last).toEqual({ titel: 'Stadtwerke Musterstadt', firma: null })
    expect(karte('Anna Beispiel', 'Pizza').titel).toBe('Anna Beispiel')
    // Personen namens Müller sind nicht die Drogerie
    expect(bezeichnungFuer({ gegenseite: 'Hans Mueller', zweck: 'Miete', buchungstext: 'GUTSCHRIFT' }).titel).toBe('Hans Mueller')
    expect(titelFuer({ gegenseite: 'Mueller Ltd. & Co. KG', zweck: '', buchungstext: 'KARTENZAHLUNG' })).toBe('Müller')
  })

  it('schreibt die Firma in die Notiz', () => {
    const csv = [KOPF, zeile('03.11.26', 'KARTENZAHLUNG', '2026-11-03T19:22 Karte1 2028-12 Osteria Nova//Berlin/DE', 'Mueller Gastro GmbH//Berlin/DE', '-32,50')].join('\n')
    const v = bankVorschau(sparkasseLesen(csv, jetzt), { buchungen: [], auftraege: [], kategorien: standardKategorien() }, jetzt)
    expect(v.posten[0].buchung).toMatchObject({ titel: 'Osteria Nova', notiz: 'Mueller Gastro', bankName: 'Osteria Nova' })
  })
})

describe('Umbenennen lernen', () => {
  const kategorien = standardKategorien()
  const csv = (...zeilen: string[]) => [KOPF, ...zeilen].join('\n')
  const essen = (t: string, betrag: string) => zeile(t, 'KARTENZAHLUNG', '', 'Mueller Gastro GmbH', betrag)

  it('benennt alle derselben Gegenseite um und merkt es sich für den nächsten Import', () => {
    const erst = bankVorschau(sparkasseLesen(csv(essen('03.11.26', '-32,50'), essen('10.11.26', '-18,00'),
      zeile('11.11.26', 'KARTENZAHLUNG', '', 'REWE Markt GmbH', '-5,00')), jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt)
    const nr = erst.posten.find((p) => p.buchung.titel === 'Mueller Gastro')!.nr
    const umbenannt = titelSetzen(erst.posten, nr, '  Osteria   Nova ')
    expect(umbenannt.map((p) => p.buchung.titel)).toEqual(['Osteria Nova', 'Osteria Nova', 'REWE'])
    expect(titelSetzen(erst.posten, nr, '   ').map((p) => p.buchung.titel)).toEqual(['Mueller Gastro', 'Mueller Gastro', 'REWE'])

    const nach = bankUebernehmen({ buchungen: [], auftraege: [], kategorien }, erst, umbenannt)
    expect(nach.buchungen.filter((b) => b.bankName === 'Mueller Gastro')).toHaveLength(2)
    expect([...namenGelernt(nach.buchungen).values()]).toEqual(['Osteria Nova'])

    // Nächster Auszug: neue Zahlung heißt gleich richtig, die alten sind „schon vorhanden“
    const bestand = { buchungen: nach.buchungen, auftraege: nach.auftraege, kategorien: nach.kategorien }
    const zweit = bankVorschau(sparkasseLesen(csv(essen('03.11.26', '-32,50'), essen('01.12.26', '-21,00')), jetzt), bestand, jetzt)
    expect(zweit.posten.map((p) => [p.buchung.titel, p.status])).toEqual([['Osteria Nova', 'doppelt'], ['Osteria Nova', 'neu']])
  })

  it('lernt auch aus späterem Umbenennen, die jüngste Buchung zählt', () => {
    const b = (kennung: string, titel: string, datum: number): Buchung => ({
      kennung, titel, betrag: 100, datum, typ: 'Ausgabe', kategorie: 'Restaurant', notiz: '', wiederkehrend: false, dauerauftragID: null, bankName: 'Mueller Gastro',
    })
    expect(namenGelernt([b('2', 'Osteria Nova', tag(5, 11)), b('1', 'Pizzeria', tag(1, 11))]).get(normalisiert('Mueller Gastro'))).toBe('Osteria Nova')
    // zurückbenannt → nichts mehr gelernt
    expect(namenGelernt([b('1', 'Osteria Nova', tag(1, 11)), b('2', 'Mueller Gastro', tag(5, 11))]).size).toBe(0)
  })
})

describe('Kategorie für Gastronomie', () => {
  it('erkennt Gastro-Betreiber als Restaurant', () => {
    const csv = [KOPF, zeile('03.11.26', 'KARTENZAHLUNG', '', 'Beispiel Gastro GmbH', '-32,50'), zeile('04.11.26', 'KARTENZAHLUNG', '', 'Gasthaus Zur Linde', '-41,00')].join('\n')
    const v = bankVorschau(sparkasseLesen(csv, jetzt), { buchungen: [], auftraege: [], kategorien: standardKategorien() }, jetzt)
    expect(v.posten.map((p) => p.buchung.kategorie)).toEqual(['Restaurant', 'Restaurant'])
  })
})

describe('Funde aus dem 3-Monats-Testauszug', () => {
  const kategorien = standardKategorien()
  const vorschau = (...zeilen: string[]) => bankVorschau(sparkasseLesen([KOPF, ...zeilen].join('\n'), jetzt), { buchungen: [], auftraege: [], kategorien }, jetzt)

  it('erkennt Marken und räumt Namen auf', () => {
    expect(titelFuer({ gegenseite: 'Nintendo of Europe SE', zweck: '', buchungstext: 'KARTENZAHLUNG' })).toBe('Nintendo')
    expect(titelFuer({ gegenseite: 'RUNDFUNK ARD, ZDF, DRADIO', zweck: '', buchungstext: 'FOLGELASTSCHRIFT' })).toBe('Rundfunkbeitrag')
    expect(titelFuer({ gegenseite: 'HUK-COBURG', zweck: '', buchungstext: 'FOLGELASTSCHRIFT' })).toBe('HUK-COBURG')
    expect(titelFuer({ gegenseite: 'Beispiel Werke of', zweck: '', buchungstext: '' })).toBe('Beispiel Werke')
  })

  it('wiederholt den PayPal-Händler nicht in der Notiz und entfernt Personal-/Mitgliedsnummern', () => {
    expect(notizFuer('1041234567890 PP.1234.PP . Lieferando.de, Ihr Einkauf bei Lieferando.de', 'Lieferando')).toBe('')
    expect(notizFuer('Lohn/Gehalt 09/2026 Personalnr. 004711', 'Beispiel Software')).toBe('Lohn/Gehalt')
    expect(notizFuer('Mitgliedsbeitrag 09.2026 Mitgl.Nr. 0012345', 'FitX')).toBe('Mitgliedsbeitrag')
  })

  it('ordnet Fitness und Spiele der Freizeit zu', () => {
    const v = vorschau(
      zeile('05.11.26', 'FOLGELASTSCHRIFT', 'Mitgliedsbeitrag', 'FitX Deutschland GmbH', '-24,90'),
      zeile('06.11.26', 'KARTENZAHLUNG', '', 'GameStop Deutschland GmbH//Berlin/DE', '-69,99'),
      zeile('07.11.26', 'FOLGELASTSCHRIFT', '1041234567890 PP.1234.PP . Sony Interactive Entertainment Network Europe Limited, Ihr Einkauf bei Sony Interactive Entertainment Network Europe Limited', 'PayPal Europe S.a.r.l. et Cie S.C.A', '-79,99'),
    )
    expect(v.posten.map((p) => [p.buchung.titel, p.buchung.kategorie])).toEqual([['FitX', 'Freizeit'], ['GameStop', 'Freizeit'], ['PlayStation', 'Freizeit']])
  })
})

describe('Name der Gegenseite geht vor Verwendungszweck', () => {
  const kat = bankStandardErgaenzen(standardKategorien()).liste
  const pruefen = (gegenseite: string, zweck: string, buchungstext: string, betrag: number) => {
    const { titel } = bezeichnungFuer({ gegenseite, zweck, buchungstext, betrag })
    const notiz = notizFuer(zweck, titel)
    const { kategorie } = kategorieFuer(titel, notiz, buchungstext, betrag < 0 ? 'Ausgabe' : 'Einnahme', verlaufAus([], jetzt), kat)
    return { titel, notiz, kategorie }
  }

  it('nimmt den Namen, der Verwendungszweck wird Notiz', () => {
    expect(pruefen('Anna Beispiel', 'Pizza Abend', 'GUTSCHR. UEBERWEISUNG', 1500)).toMatchObject({ titel: 'Anna Beispiel', notiz: 'Pizza Abend' })
    expect(pruefen('Stadtwerke Beispielstadt GmbH', 'Abschlag Strom 11/2026', 'FOLGELASTSCHRIFT', -5800))
      .toEqual({ titel: 'Stadtwerke Beispielstadt', notiz: 'Abschlag Strom', kategorie: 'Nebenkosten' })
  })

  it('Dividenden heißen nach dem Wertpapier, die Bank steht in der Notiz', () => {
    expect(pruefen('S Broker AG & Co. KG', 'Dividende SAP SE ISIN DE0007164600 10 Stk', 'GUTSCHRIFT', 1870))
      .toEqual({ titel: 'Dividende SAP', notiz: '10 Stk', kategorie: 'Zinsen & Dividenden' })
    expect(bezeichnungFuer({ gegenseite: 'S Broker AG & Co. KG', zweck: 'Dividende SAP SE ISIN DE0007164600 10 Stk', buchungstext: 'GUTSCHRIFT', betrag: 1870 }))
      .toEqual({ titel: 'Dividende SAP', firma: 'S Broker' })
    expect(pruefen('Deutsche WertpapierService Bank AG', 'Ertragsgutschrift iShares Core MSCI World ISIN IE00B4L5Y983', 'WERTPAPIERE', 1234))
      .toMatchObject({ titel: 'Ausschüttung iShares Core MSCI World', kategorie: 'Zinsen & Dividenden' })
    expect(pruefen('Max Beispiel', 'Dividende Apple Inc WKN 865985 per 15.11.2026', 'GUTSCHRIFT', 312))
      .toMatchObject({ titel: 'Dividende Apple', kategorie: 'Zinsen & Dividenden' })
    expect(pruefen('', 'Dividende Allianz SE ISIN DE0008404005', 'WERTPAPIERE', 2210))
      .toMatchObject({ titel: 'Dividende Allianz', kategorie: 'Zinsen & Dividenden' })
    expect(pruefen('S Broker AG & Co. KG', 'AUSSCHUETTUNG VANGUARD FTSE ALL-WORLD, 25,123 Stk', 'GUTSCHRIFT', 845).titel).toBe('Ausschüttung Vanguard Ftse All-World')
    // ohne erkennbares Wertpapier nur die Art
    expect(bezeichnungFuer({ gegenseite: 'S Broker AG & Co. KG', zweck: 'Dividende ISIN DE0007164600', buchungstext: '', betrag: 500 }).titel).toBe('Dividende')
    // Abbuchungen sind keine Dividende
    expect(bezeichnungFuer({ gegenseite: 'S Broker AG & Co. KG', zweck: 'Dividende SAP Storno', buchungstext: '', betrag: -500 }).titel).toBe('S Broker')
  })

  it('eine Gutschrift ist weiter eine Erstattung', () => {
    expect(pruefen('Beispiel Versand GmbH', 'Gutschrift Retoure Bestellung', 'GUTSCHRIFT', 2999).kategorie).toBe('Erstattung')
  })
})
