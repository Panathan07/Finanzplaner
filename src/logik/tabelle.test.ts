import { describe, expect, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { crc32 } from './zip'
import { mappe, tabellenDatei, type MappeDaten } from './mappe'
import type { Buchung, Dauerauftrag } from '../daten/modelle'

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

  it('baut die Blätter', () => {
    const blaetter = mappe(daten)
    expect(blaetter.map((b) => b.name)).toEqual(['Buchungen', 'Monate', 'Kategorien', 'Daueraufträge'])
    expect(blaetter[0].zeilen).toHaveLength(6)
    // Monate: 2 Monate 2025 + Summe, Leerzeile, 1 Monat 2026 + Summe, Leerzeile, Gesamt
    const monate = blaetter[1].zeilen.map((z) => z[0]?.wert)
    expect(monate).toEqual(['Monat', 'November 2025', 'Dezember 2025', 'Summe 2025', undefined, 'Januar 2026', 'Summe 2026', undefined, 'Gesamt'])
    // Gesamt-Saldo
    expect(blaetter[1].zeilen.at(-1)![3]!.wert).toBeCloseTo((250000 + 260000 - 4567 - 85000 - 2350) / 100)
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

    // Zum Ansehen: TABELLE_ORDNER=/pfad npm test
    const ordner = process.env.TABELLE_ORDNER
    if (ordner) {
      writeFileSync(`${ordner}/${x.name}`, x.daten)
      writeFileSync(`${ordner}/${o.name}`, o.daten)
    }
  })
})
