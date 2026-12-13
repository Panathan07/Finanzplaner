import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { crc32 } from './zip'
import { mappe, tabellenDatei, type MappeDaten } from './mappe'
import type { Buchung, Dauerauftrag, Wertpapier } from '../daten/modelle'
import { neuesKonto } from './konten'

function buchung(tag: string, typ: Buchung['typ'], kategorie: string, titel: string, betrag: number, notiz = ''): Buchung {
  const [j, m, d] = tag.split('-').map(Number)
  return {
    kennung: `${tag}-${titel}`, titel, betrag, datum: new Date(j, m - 1, d).getTime(), typ, kategorie, notiz,
    wiederkehrend: false, dauerauftragID: null,
  }
}

const auftrag: Dauerauftrag = {
  kennung: 'A1', titel: 'Miete', betrag: 85000, typ: 'Ausgabe', kategorie: 'Wohnen', notiz: '',
  start: new Date(2025, 0, 1).getTime(), intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 0,
  pausiert: false, gebuchtBis: new Date(2026, 11, 1).getTime(), erstelltAm: 0,
}

const daten: MappeDaten = {
  buchungen: [
    buchung('2025-11-03', 'Ausgabe', 'Lebensmittel', 'Supermarkt', 4567, 'Wocheneinkauf'),
    buchung('2025-11-28', 'Einnahme', 'Gehalt', 'Gehalt', 250000),
    buchung('2025-12-01', 'Ausgabe', 'Wohnen', 'Miete', 85000),
    buchung('2026-01-15', 'Ausgabe', 'Freizeit', 'Kino & <Popcorn> "groß"', 2350),
    buchung('2026-01-28', 'Einnahme', 'Gehalt', 'Gehalt', 260000),
  ],
  auftraege: [auftrag],
  kategorien: [
    { id: '1', name: 'Gehalt', typ: 'Einnahme', symbol: '', farbe: '' },
    { id: '2', name: 'Wohnen', typ: 'Ausgabe', symbol: '', farbe: '' },
    { id: '3', name: 'Lebensmittel', typ: 'Ausgabe', symbol: '', farbe: '' },
  ],
}

const lesbar = (b: Uint8Array) => new TextDecoder().decode(b)

describe('Tabellen-Export', () => {
  it('crc32 stimmt', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })

  it('baut ein Blatt je Jahr mit Monaten nebeneinander', () => {
    const blaetter = mappe(daten)
    expect(blaetter.map((b) => b.name)).toEqual(['2025', '2026', 'Kategorien', 'Daueraufträge'])
    const j = blaetter[0]
    // Übersicht + 12 Monate à 4 Spalten, dazwischen je eine leere Spalte
    expect(j.breiten).toHaveLength(13 * 4 + 12)
    const titel = j.zeilen[0].filter((z) => z?.art === 'kopf').map((z) => z!.wert)
    expect(titel).toEqual(['Jahr 2025', 'Januar 2025', 'Februar 2025', 'März 2025', 'April 2025', 'Mai 2025', 'Juni 2025',
      'Juli 2025', 'August 2025', 'September 2025', 'Oktober 2025', 'November 2025', 'Dezember 2025'])
    // Saldo des Jahres 2025: 2500 − 45,67 − 850
    expect(j.zeilen[3][3]!.wert).toBeCloseTo(1604.33)
    // November-Block beginnt bei Spalte 11 × 5 = 55: Saldo und erste Buchung
    expect(j.zeilen[3][58]!.wert).toBeCloseTo(2454.33)
    expect(j.zeilen[5][56]!.wert).toBe('Supermarkt')
    expect(j.zeilen[5][58]!.wert).toBeCloseTo(-45.67)
  })

  it('Umbuchungen zählen nicht als Ausgabe; Blatt „Konten“ mit Ständen und Gespart', () => {
    const giro = { ...neuesKonto('giro', undefined, 0), startSaldo: 100000, startDatum: new Date(2025, 10, 1).getTime() }
    const tg = { ...neuesKonto('tagesgeld', 'Tagesgeld', 1), kennung: 'TG', startSaldo: 0, startDatum: new Date(2025, 10, 1).getTime() }
    const spar: Buchung = { ...buchung('2025-11-29', 'Ausgabe', 'Umbuchung', 'Sparrate', 50000), gegenkonto: 'TG' }
    const zins: Buchung = { ...buchung('2025-12-31', 'Einnahme', 'Zinsen', 'Zinsen', 100), konto: 'TG' }
    const blaetter = mappe({ ...daten, buchungen: [...daten.buchungen, spar, zins], konten: [giro, tg] }, new Date(2026, 11, 11))
    expect(blaetter.map((b) => b.name)).toEqual(['2025', '2026', 'Kategorien', 'Konten', 'Daueraufträge'])
    // Saldo 2025 unverändert bis auf die Zinsen: die Sparrate ist keine Ausgabe
    expect(blaetter[0].zeilen[2][3]!.wert).toBeCloseTo(45.67 + 850)
    expect(blaetter[0].zeilen[3][3]!.wert).toBeCloseTo(1604.33 + 1)
    // November-Block: Sparrate grau mit „Girokonto → Tagesgeld“
    const zeile = blaetter[0].zeilen.find((z) => z[56]?.wert === 'Sparrate')!
    expect(zeile[57]!.wert).toBe('Girokonto → Tagesgeld')
    expect(zeile[58]).toMatchObject({ wert: 500, farbe: 'grau' })
    // Kategorien ohne „Umbuchung“
    expect(blaetter[2].zeilen.some((z) => z[0]?.wert === 'Umbuchung')).toBe(false)
    // Konten: Ende 2025 (Girokonto: 1000 − 45,67 + 2500 − 500 − 850 = 2104,33), Tagesgeld 501
    const k = blaetter[3]
    expect(k.zeilen[0].map((z) => z?.wert)).toEqual(['Konto', 'Art', 'Ende 2025', 'Heute'])
    const [name, art, ende25, heute] = k.zeilen[1].map((z) => z?.wert)
    expect([name, art]).toEqual(['Girokonto', 'Girokonto'])
    expect(ende25).toBeCloseTo(2104.33)
    expect(heute).toBeCloseTo(2104.33 - 23.5 + 2600)
    expect(k.zeilen[2].map((z) => z?.wert)).toEqual(['Tagesgeld', 'Tagesgeld', 501, 501])
    const jahr2025 = k.zeilen.find((z) => z[0]?.wert === '2025')!
    expect(jahr2025[1]!.wert).toBe(500)
    expect(jahr2025[2]!.wert).toBeCloseTo(50000 / 250100)
    expect(jahr2025[3]!.wert).toBe(1)
  })

  it('Blatt „Depot“ und Depotwert im Blatt „Konten“', () => {
    const giro = { ...neuesKonto('giro', undefined, 0), startSaldo: 500000, startDatum: new Date(2025, 10, 1).getTime() }
    const depot = { ...neuesKonto('depot', 'S Broker', 1), kennung: 'D' }
    const w: Wertpapier = { kennung: 'W', depot: 'D', name: 'MSCI World', isin: 'IE00B4L5Y983', wkn: null, art: 'etf', waehrung: 'USD', farbe: '#000', archiviert: false, erstelltAm: 0 }
    const kauf: Buchung = { ...buchung('2025-12-01', 'Ausgabe', 'Umbuchung', 'Kauf', 100000), gegenkonto: 'D', wertpapier: 'W', stueck: 10_000_000 }
    const verkauf: Buchung = { ...buchung('2026-01-10', 'Ausgabe', 'Umbuchung', 'Verkauf', 30000), konto: 'D', gegenkonto: 'GIROKONTO', wertpapier: 'W', gewinn: 5000 }
    const div: Buchung = { ...buchung('2026-01-20', 'Einnahme', 'Zinsen & Dividenden', 'Dividende', 1200), wertpapier: 'W' }
    const bewertung = { kennung: 'W|x', wertpapier: 'W', datum: new Date(2025, 11, 31).getTime(), wert: 110000, stueck: null, kurs: null, quelle: 'hand' as const }
    const blaetter = mappe({ ...daten, buchungen: [...daten.buchungen, kauf, verkauf, div], konten: [giro, depot], wertpapiere: [w], bewertungen: [bewertung] }, new Date(2026, 11, 11))
    expect(blaetter.map((b) => b.name)).toEqual(['2025', '2026', 'Kategorien', 'Konten', 'Depot', 'Daueraufträge'])
    const k = blaetter[3]
    // Depot: Ende 2025 ≈ 1.100 € (Bewertung), heute 1.100 − 300 = 800 €
    expect(k.zeilen[2].map((z) => z?.wert)).toEqual(['S Broker', 'Depot (≈ Wert)', 1100, 800])
    const jahr2026 = k.zeilen.find((z) => z[0]?.wert === '2026')!
    expect(jahr2026[4]!.wert).toBe(12)
    const dep = blaetter[4]
    expect(dep.zeilen[1].map((z) => z?.wert).slice(0, 9)).toEqual(['S Broker', 'MSCI World', 'ETF', 'IE00B4L5Y983', 1000, 300, 700, 12, 800])
    expect(dep.zeilen[1][10]!.wert).toBe('')   // Bewertung ohne Stück → Stückzahl unbekannt
    const jahr = dep.zeilen.find((z) => z[0]?.wert === '2026' && z[1]?.wert === 'S Broker')!
    expect(jahr.slice(2).map((z) => z?.wert)).toEqual([300, 12, 50])
  })

  it('schreibt xlsx und ods', () => {
    const jetzt = new Date(2026, 11, 11, 12)
    const x = tabellenDatei(daten, 'xlsx', jetzt)
    const o = tabellenDatei(daten, 'ods', jetzt)
    expect(x.name).toBe('Finanzplaner_2026-12-11.xlsx')
    expect(o.name).toBe('Finanzplaner_2026-12-11.ods')
    // ZIP-Signatur
    expect([...x.daten.slice(0, 4)]).toEqual([0x50, 0x4b, 3, 4])
    // ods: mimetype als erster Eintrag
    expect(lesbar(o.daten.slice(30, 38))).toBe('mimetype')
    expect(lesbar(o.daten.slice(38, 38 + 46))).toBe('application/vnd.oasis.opendocument.spreadsheet')
    // Sonderzeichen maskiert
    expect(lesbar(x.daten)).toContain('Kino &amp; &lt;Popcorn&gt; &quot;groß&quot;')
    expect(lesbar(o.daten)).toContain('office:date-value="2025-11-03"')
    // Excel-Datum 03.11.2025 = 45964
    expect(lesbar(x.daten)).toContain('<v>45964</v>')
    expect(lesbar(x.daten)).toContain('<mergeCell ref="A1:D1"/>')
    expect(lesbar(o.daten)).toContain('table:number-columns-spanned="4"')

    // Zum Ansehen: TABELLE_ORDNER=/pfad npm test
    const ordner = process.env.TABELLE_ORDNER
    if (ordner) {
      writeFileSync(`${ordner}/${x.name}`, x.daten)
      writeFileSync(`${ordner}/${o.name}`, o.daten)
    }
  })
})
