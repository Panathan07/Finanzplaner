import { describe, expect, it } from 'vitest'
import { GIROKONTO, type Buchung, type Konto, type Wertpapier } from '../../../daten/modelle'
import { standardKategorien } from '../../kategorien'
import { neuesKonto } from '../../konten'
import { neuesWertpapier, STUECK_FAKTOR } from '../../depot'
import { sparkasseLesen } from '../sparkasse'
import { notizFuer } from '../bereinigen'
import { bankUebernehmen, bankVorschau, type KontoKontext, umbuchungSetzen, wertpapierAuswahl, wertpapierSetzen } from '../zuordnen'
import { depotFuer, depotUmsatz, isinsIn, stueckIn, wertpapierFuer, wertpapiereGelernt } from './depot'

// Alles erfunden – Namen, Nummern und Verwendungszwecke nur im Stil echter Auszüge
const u = (gegenseite: string, zweck: string, betrag: number, buchungstext = '') => ({ gegenseite, zweck, betrag, buchungstext })

describe('Depot-Umsätze erkennen', () => {
  it('Kauf, Sparplan, Verkauf, Dividende und Gebühren', () => {
    expect(depotUmsatz(u('S Broker AG & Co. KG', 'Kauf iShares Core MSCI World', -25000, 'WERTPAPIERABRECHNUNG')))
      .toEqual({ anbieter: 'S Broker', art: 'kauf' })
    expect(depotUmsatz(u('DekaBank Deutsche Girozentrale', 'Sparplan Deka-Depot 12345', -10000, 'LASTSCHRIFT')))
      .toEqual({ anbieter: 'Deka', art: 'kauf' })
    expect(depotUmsatz(u('S-Broker', 'Verkauf 3 Stk', 31000))).toEqual({ anbieter: 'S Broker', art: 'verkauf' })
    expect(depotUmsatz(u('Union Investment', 'Ertragsgutschrift UniGlobal', 412))).toEqual({ anbieter: 'Union Investment', art: 'ertrag' })
    expect(depotUmsatz(u('S Broker AG & Co. KG', 'Depotentgelt 2026', -1200))).toEqual({ anbieter: 'S Broker', art: 'kosten' })
    expect(depotUmsatz(u('DekaBank', 'Vorabpauschale 2026', -87))).toEqual({ anbieter: 'Deka', art: 'kosten' })
    // eine Kaufabrechnung, die auch die Provision nennt, bleibt ein Kauf
    expect(depotUmsatz(u('S Broker', 'Wertpapierkauf inkl. Gebühr 4,95', -25495))?.art).toBe('kauf')
    // ohne bekannten Anbieter: Wertpapier-Stichwort oder Dividende
    expect(depotUmsatz(u('Musterbank', 'Wertpapierkauf ISIN IE00B4L5Y983', -5000))).toEqual({ anbieter: null, art: 'kauf' })
    expect(depotUmsatz(u('', 'Dividende Musterfirma AG', 150))).toEqual({ anbieter: null, art: 'ertrag' })
  })

  it('keine Fehltreffer bei normalen Umsätzen', () => {
    expect(depotUmsatz(u('REWE Markt', 'Einkauf', -2000))).toBeNull()
    expect(depotUmsatz(u('Kino am Park', 'Dekade-Party', -1500))).toBeNull()
    expect(depotUmsatz(u('', 'Zinsgutschrift', 1250, 'ABSCHLUSS'))).toBeNull()
    expect(depotUmsatz(u('Max Beispiel', 'Sparen Dezember', -30000))).toBeNull()
  })

  it('ISIN, Stückzahl', () => {
    expect(isinsIn('Kauf IE00B4L5Y983 und XX0000000000 sowie de0008474503')).toEqual(['IE00B4L5Y983', 'DE0008474503'])
    expect(stueckIn('Kauf STK 2,5 zu 100,00')).toBe(2.5 * STUECK_FAKTOR)
    expect(stueckIn('0,123456 Anteile')).toBe(123456)
    expect(stueckIn('Stück: 3')).toBe(3 * STUECK_FAKTOR)
    expect(stueckIn('Kauf für 250,00 EUR')).toBeNull()
    // die Notiz zerlegt Dezimalzahlen nicht
    expect(notizFuer('Kauf ETF STK 1,25 Kurs 100,00', 'S Broker')).toBe('ETF STK 1,25 Kurs 100,00')
  })

  it('Depot zum Anbieter', () => {
    const s: Konto = { ...neuesKonto('depot', 'S Broker Depot'), kennung: 'DS' }
    const d: Konto = { ...neuesKonto('depot', 'Deka-Depot'), kennung: 'DD' }
    const alt: Konto = { ...neuesKonto('depot', 'Altes Depot'), kennung: 'ALT', archiviert: true }
    expect(depotFuer('Deka', [s, d])).toEqual({ depot: 'DD', sicher: true })
    expect(depotFuer('S Broker', [s, d])).toEqual({ depot: 'DS', sicher: true })
    expect(depotFuer('Union Investment', [s, d])).toEqual({ depot: 'DS', sicher: false })
    expect(depotFuer(null, [alt, d])).toEqual({ depot: 'DD', sicher: true })
    expect(depotFuer('Deka', [neuesKonto('giro')])).toBeNull()
  })

  it('Wertpapier über ISIN, WKN, Name, früher oder als einziges', () => {
    const etf: Wertpapier = { ...neuesWertpapier('DS', 'MSCI World ETF'), kennung: 'ETF', isin: 'IE00B4L5Y983' }
    const fonds: Wertpapier = { ...neuesWertpapier('DS', 'Deka Global Champions'), kennung: 'F', wkn: 'DK0ECS' }
    const alt: Wertpapier = { ...neuesWertpapier('DS', 'Altfonds'), kennung: 'ALT', archiviert: true }
    const liste = [etf, fonds, alt]
    const leer = new Map<string, string>()
    expect(wertpapierFuer('Kauf IE00B4L5Y983', 'S Broker', liste, leer)).toEqual({ kennung: 'ETF', grund: 'ISIN' })
    expect(wertpapierFuer('Sparplan WKN DK0ECS', 'Deka', liste, leer)).toEqual({ kennung: 'F', grund: 'WKN' })
    expect(wertpapierFuer('Kauf Deka Global Champions CF', 'Deka', liste, leer)).toEqual({ kennung: 'F', grund: 'Name' })
    expect(wertpapierFuer('Sparplan 12345', 'Deka', liste, leer)).toBeNull()
    const frueher: Buchung = {
      kennung: 'B', titel: 'Deka', bankName: 'Deka', betrag: 100, datum: 1, typ: 'Ausgabe', kategorie: 'Umbuchung', notiz: '',
      wiederkehrend: false, dauerauftragID: null, gegenkonto: 'DS', wertpapier: 'F',
    }
    expect(wertpapierFuer('Sparplan 12345', 'Deka', liste, wertpapiereGelernt([frueher]))).toEqual({ kennung: 'F', grund: 'wie früher' })
    expect(wertpapierFuer('Kauf', 'S Broker', [etf, alt], leer)).toEqual({ kennung: 'ETF', grund: 'einziges Wertpapier' })
  })
})

// MARK: - Im Import

const KOPF = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"'
const GIRO_NR = 'DE02120300000000202051'
const FREMD_NR = 'DE89370400440532013000'
const zeile = (tag: string, text: string, zweck: string, wer: string, betrag: string) =>
  [GIRO_NR, tag, tag, text, zweck, '', '', '', '', '', '', wer, FREMD_NR, '', betrag, 'EUR', 'Umsatz gebucht'].map((f) => `"${f}"`).join(';')
const DATEI = [
  KOPF,
  zeile('03.12.26', 'WERTPAPIERABRECHNUNG', 'Kauf iShares Core MSCI World ISIN IE00B4L5Y983 STK 2,5', 'S Broker AG & Co. KG', '-250,00'),
  zeile('04.12.26', 'LASTSCHRIFT', 'Sparplan Deka-Depot 12345', 'DekaBank Deutsche Girozentrale', '-100,00'),
  zeile('05.12.26', 'GUTSCHRIFT', 'Ertragsgutschrift IE00B4L5Y983', 'S Broker AG & Co. KG', '3,12'),
  zeile('06.12.26', 'LASTSCHRIFT', 'Depotentgelt 2026', 'S Broker AG & Co. KG', '-12,00'),
  zeile('07.12.26', 'KARTENZAHLUNG', 'Einkauf', 'REWE Markt', '-20,00'),
].join('\r\n')
const jetzt = new Date(2026, 11, 13).getTime()

describe('Depot-Umsätze im Bank-Import', () => {
  const kategorien = standardKategorien()
  const giro = neuesKonto('giro')
  const tg: Konto = { ...neuesKonto('tagesgeld', 'Tagesgeld'), kennung: 'TG' }
  const sDepot: Konto = { ...neuesKonto('depot', 'S Broker Depot'), kennung: 'DS' }
  const dDepot: Konto = { ...neuesKonto('depot', 'Deka-Depot'), kennung: 'DD' }
  const etf: Wertpapier = { ...neuesWertpapier('DS', 'MSCI World ETF'), kennung: 'ETF', isin: 'IE00B4L5Y983' }
  const aktie: Wertpapier = { ...neuesWertpapier('DS', 'Musterfirma AG'), kennung: 'AKTIE', art: 'aktie' }
  const deka: Wertpapier = { ...neuesWertpapier('DD', 'Deka Global Champions'), kennung: 'DEKA' }
  const ctx = (konten: Konto[]): KontoKontext => ({ konten, kontoVon: () => GIROKONTO, eigene: new Map() })
  const bestand = { buchungen: [], auftraege: [], kategorien, wertpapiere: [etf, aktie, deka] }

  it('Kauf und Sparplan → Umbuchung ins passende Depot mit Wertpapier; Dividende und Gebühr', () => {
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), bestand, jetzt, ctx([giro, tg, sDepot, dDepot]))
    const [kauf, sparplan, dividende, gebuehr, rewe] = v.posten
    expect(kauf.buchung).toMatchObject({
      titel: 'S Broker', typ: 'Ausgabe', kategorie: 'Umbuchung', gegenkonto: 'DS', betrag: 25000, wertpapier: 'ETF', stueck: 2.5 * STUECK_FAKTOR,
    })
    expect(kauf).toMatchObject({ sicherheit: 'sicher', aktiv: true })
    expect(kauf.umbuchungGrund).toContain('Wertpapierkauf bei S Broker')
    expect(kauf.umbuchungGrund).toContain('ISIN')
    expect(sparplan.buchung).toMatchObject({ titel: 'Deka', kategorie: 'Umbuchung', gegenkonto: 'DD', wertpapier: 'DEKA' })
    expect(sparplan.buchung.stueck).toBeUndefined()
    expect(dividende.buchung).toMatchObject({ typ: 'Einnahme', kategorie: 'Zinsen & Dividenden', wertpapier: 'ETF' })
    expect(dividende.buchung.gegenkonto).toBeUndefined()
    expect(gebuehr.buchung).toMatchObject({ typ: 'Ausgabe', kategorie: 'Steuern & Gebühren' })
    expect(gebuehr.buchung.gegenkonto).toBeUndefined()
    expect(rewe.buchung).toMatchObject({ kategorie: 'Lebensmittel' })
    expect(rewe.buchung.wertpapier).toBeUndefined()

    // Übernehmen behält Wertpapier und Stückzahl
    const neu = bankUebernehmen(bestand, v, v.posten).buchungen
    expect(neu.find((b) => b.gegenkonto === 'DS')).toMatchObject({ wertpapier: 'ETF', stueck: 2.5 * STUECK_FAKTOR })
    expect(neu.find((b) => b.typ === 'Einnahme')).toMatchObject({ wertpapier: 'ETF' })
  })

  it('Auswahl der Wertpapiere je Zeile; anderes Ziel oder anderes Wertpapier → ohne Stückzahl', () => {
    const konten = [giro, tg, sDepot, dDepot]
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), bestand, jetzt, ctx(konten))
    const auswahl = (i: number, posten = v.posten) => wertpapierAuswahl(posten[i], konten, bestand.wertpapiere).map((w) => w.kennung)
    expect(auswahl(0)).toEqual(['ETF', 'AKTIE'])
    expect(auswahl(1)).toEqual(['DEKA'])
    expect(auswahl(2)).toEqual(['ETF', 'AKTIE', 'DEKA'])
    expect(auswahl(3)).toEqual([])
    expect(auswahl(4)).toEqual([])

    const anders = wertpapierSetzen(v.posten, 0, 'AKTIE')
    expect(anders[0].buchung).toMatchObject({ wertpapier: 'AKTIE' })
    expect(anders[0].buchung.stueck).toBeUndefined()
    expect(wertpapierSetzen(v.posten, 0, null)[0].buchung.wertpapier).toBeUndefined()
    // dasselbe Ziel nochmal gewählt: bleibt; aufs Tagesgeld: Wertpapier weg
    expect(umbuchungSetzen(v.posten, 0, 'DS')[0].buchung).toMatchObject({ wertpapier: 'ETF', stueck: 2.5 * STUECK_FAKTOR })
    const aufsTg = umbuchungSetzen(v.posten, 0, 'TG')
    expect(aufsTg[0].buchung).toMatchObject({ gegenkonto: 'TG' })
    expect(aufsTg[0].buchung.wertpapier).toBeUndefined()
    expect(auswahl(0, aufsTg)).toEqual([])
  })

  it('mehrere Depots ohne passenden Namen → bitte prüfen', () => {
    const a: Konto = { ...neuesKonto('depot', 'Depot A'), kennung: 'A' }
    const b: Konto = { ...neuesKonto('depot', 'Depot B'), kennung: 'B' }
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), { ...bestand, wertpapiere: [] }, jetzt, ctx([giro, a, b]))
    expect(v.posten[0].buchung).toMatchObject({ kategorie: 'Umbuchung', gegenkonto: 'A' })
    expect(v.posten[0].sicherheit).toBe('pruefen')
    expect(v.posten[0].umbuchungGrund).toContain('welches Depot')
    expect(v.posten[0].buchung.wertpapier).toBeUndefined()
  })

  it('ohne Depot: Hinweis statt Umbuchung – und nicht aufs Tagesgeld', () => {
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), bestand, jetzt, ctx([giro, tg]))
    const [kauf, sparplan] = v.posten
    for (const p of [kauf, sparplan]) {
      expect(p.buchung.gegenkonto).toBeUndefined()
      expect(p.buchung.kategorie).not.toBe('Umbuchung')
      expect(p.sicherheit).toBe('pruefen')
      expect(p.hinweis).toContain('Depot an')
    }
    expect(sparplan.hinweis).toContain('bei Deka')
  })

  it('gelernte Umbuchung geht vor', () => {
    const titel = bankVorschau(sparkasseLesen(DATEI, jetzt), bestand, jetzt, ctx([giro, tg, sDepot, dDepot])).posten[1].buchung.titel
    const frueher: Buchung = {
      kennung: 'F', titel, betrag: 5000, datum: new Date(2026, 9, 4).getTime(), typ: 'Ausgabe', kategorie: 'Umbuchung', notiz: '',
      wiederkehrend: false, dauerauftragID: null, gegenkonto: 'DS', wertpapier: 'AKTIE',
    }
    const v = bankVorschau(sparkasseLesen(DATEI, jetzt), { ...bestand, buchungen: [frueher] }, jetzt, ctx([giro, tg, sDepot, dDepot]))
    expect(v.posten[1].buchung).toMatchObject({ gegenkonto: 'DS', wertpapier: 'AKTIE' })
    expect(v.posten[1].umbuchungGrund).toContain('wie bei früheren Umbuchungen')
  })
})
