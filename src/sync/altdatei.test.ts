import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buchungsKennung } from '../logik/planer'
import { altdateiLesen, centAusDezimaltext, AltdateiFehler } from './altdatei'

// Beispiel im alten Format (ausgedacht – keine echten Daten im öffentlichen Repository)
const beispiel = JSON.stringify({
  format: 'Finanzen-Sync', version: 1, geschriebenAm: 818598375.2,
  daten: {
    buchungen: {
      'AAAAAAAA-0000-4000-8000-000000000001': { titel: 'Döner', betrag: '4.4', datum: 818511840, typ: 'Ausgabe',
        kategorie: 'Mensa', notiz: '', wiederkehrend: false },
      'aaaaaaaa-0000-4000-8000-000000000002': { titel: 'Gehalt', betrag: '800', datum: 815180400, typ: 'Einnahme',
        kategorie: 'Gehalt', notiz: 'Dez', wiederkehrend: false, dauerauftragID: 'bbbbbbbb-0000-4000-8000-000000000001' },
    },
    auftraege: {
      'BBBBBBBB-0000-4000-8000-000000000001': { titel: 'Gehalt', betrag: '800', typ: 'Einnahme', kategorie: 'Gehalt',
        notiz: '', start: 812498400, intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 844034400, anzahl: 12,
        pausiert: false, gebuchtBis: 815180400, erstelltAm: 818183794.9 },
    },
    kategorien: [
      { id: '5EABC935-0000-4000-8000-000000000001', name: 'Mensa', typRaw: 'Ausgabe', symbol: 'fork.knife', rot: 0.64, gruen: 0.52, blau: 0.37 },
      { id: '5EABC935-0000-4000-8000-000000000002', name: 'Gehalt', typRaw: 'Einnahme', symbol: 'banknote', rot: 0.2, gruen: 0.78, blau: 0.35 },
    ],
  },
})

describe('Alte Speicherdatei', () => {
  it('Beträge exakt in Cent', () => {
    expect(centAusDezimaltext('4.4')).toBe(440)
    expect(centAusDezimaltext('415')).toBe(41500)
    expect(centAusDezimaltext('12.345')).toBe(1235)
    expect(centAusDezimaltext('0.1')).toBe(10)
    expect(centAusDezimaltext('-3.5')).toBe(-350)
  })

  it('liest Buchungen, Daueraufträge und Kategorien', () => {
    const d = altdateiLesen(beispiel)
    const doener = d.buchungen['AAAAAAAA-0000-4000-8000-000000000001']
    expect(doener).toMatchObject({ titel: 'Döner', betrag: 440, typ: 'Ausgabe', dauerauftragID: null })
    expect(new Date(doener.datum).toISOString()).toBe('2026-12-09T12:24:00.000Z')
    // Kennungen werden groß geschrieben (wie Swift)
    expect(d.buchungen['AAAAAAAA-0000-4000-8000-000000000002'].dauerauftragID).toBe('BBBBBBBB-0000-4000-8000-000000000001')
    expect(d.auftraege['BBBBBBBB-0000-4000-8000-000000000001']).toMatchObject({ betrag: 80000, einheit: 'monate', gebuchtBis: expect.any(Number) })
    expect(d.kategorien.map((k) => [k.name, k.symbol, k.farbe])).toEqual([
      ['Mensa', 'utensils', '#A3855E'], ['Gehalt', 'banknote', '#33C759'],
    ])
    expect(d.geloescht).toEqual({})
  })

  it('lehnt fremde Dateien ab', () => {
    expect(() => altdateiLesen('kein json')).toThrow(AltdateiFehler)
    expect(() => altdateiLesen('{"format":"anders"}')).toThrow(AltdateiFehler)
    expect(() => altdateiLesen('{"format":"Finanzen-Sync","version":2}')).toThrow(/neueren/)
  })

  // Nur auf dem Mac mit der echten Datei in iCloud Drive (nicht in GitHub)
  const echt = join(homedir(), 'Library/Mobile Documents/com~apple~CloudDocs/Saves/Finanzen-Sync.json')
  it.runIf(existsSync(echt))('echte Speicherdatei: alles lesbar, Dauerauftrag-Kennungen stimmen', () => {
    const d = altdateiLesen(readFileSync(echt, 'utf8'))
    expect(Object.keys(d.buchungen).length).toBeGreaterThan(0)
    for (const b of Object.values(d.buchungen)) {
      expect(Number.isInteger(b.betrag)).toBe(true)
      // Vom Planer eingetragene Buchungen haben eine Kennung der Version 5 (sonst von Hand verknüpft)
      if (b.dauerauftragID && b.kennung[14] === '5') {
        expect(buchungsKennung(b.dauerauftragID, b.datum)).toBe(b.kennung)
      }
    }
    expect(d.kategorien.every((k) => !k.symbol.includes('.'))).toBe(true)
  })
})
