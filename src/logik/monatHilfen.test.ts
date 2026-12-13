import { describe, expect, it } from 'vitest'
import type { Buchung, Vorlage } from '../daten/modelle'
import {
  alsVorlage, buchungAusVorlage, kategorieSummen, loeschenText, loeschenTitel, monatsTitel, nachTagen,
  prozent, saldo, standardDatum, tagesTitel, tagSetzen, vorlagenKonten, vorlagenMenueText, vorlagenSortiert,
} from './monatHilfen'
import { neuesKonto } from './konten'
import { neuesWertpapier } from './depot'

let n = 0
function b(teil: Partial<Buchung>): Buchung {
  return {
    kennung: `K${n++}`, titel: '', betrag: 100, datum: new Date(2026, 11, 2, 12).getTime(), typ: 'Ausgabe',
    kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false, dauerauftragID: null, ...teil,
  }
}

function v(teil: Partial<Vorlage>): Vorlage {
  return {
    kennung: `V${n++}`, name: 'Tanken', titel: 'Aral', betrag: null, typ: 'Ausgabe', kategorie: 'Transport',
    notiz: '', wiederkehrend: false, nutzungen: 0, erstelltAm: 0, ...teil,
  }
}

describe('kategorieSummen', () => {
  it('summiert je Kategorie, größte zuerst, Buchungen neueste zuerst', () => {
    const alt = b({ kategorie: 'Miete', betrag: 80000, datum: 1 })
    const s = kategorieSummen([
      b({ betrag: 1250 }), alt, b({ betrag: 750 }), b({ kategorie: 'Miete', betrag: 100, datum: 5 }),
    ])
    expect(s.map((x) => [x.kategorie, x.betrag])).toEqual([['Miete', 80100], ['Lebensmittel', 2000]])
    expect(s[0].buchungen.at(-1)).toBe(alt)
  })
  it('leer bleibt leer', () => expect(kategorieSummen([])).toEqual([]))
})

describe('Tage', () => {
  it('gruppiert nach Kalendertag, neuester zuerst', () => {
    const t = nachTagen([
      b({ datum: new Date(2026, 11, 1, 9).getTime() }),
      b({ datum: new Date(2026, 11, 3, 8).getTime() }),
      b({ datum: new Date(2026, 11, 1, 18).getTime(), titel: 'spät' }),
    ])
    expect(t.map((g) => new Date(g.tag).getDate())).toEqual([3, 1])
    expect(t[1].buchungen[0].titel).toBe('spät')
  })
  it('Titel Heute / Gestern / Wochentag', () => {
    const jetzt = new Date(2026, 11, 11, 10).getTime()
    expect(tagesTitel(new Date(2026, 11, 11, 23).getTime(), jetzt)).toBe('Heute')
    expect(tagesTitel(new Date(2026, 11, 10, 1).getTime(), jetzt)).toBe('Gestern')
    expect(tagesTitel(new Date(2026, 11, 2).getTime(), jetzt)).toBe('Mittwoch, 2. Dezember')
  })
  it('Saldo', () => {
    expect(saldo([b({ typ: 'Einnahme', betrag: 5000 }), b({ betrag: 1250 })])).toBe(3750)
  })
  it('Monatstitel', () => expect(monatsTitel(new Date(2026, 11, 1).getTime())).toBe('Dezember 2026'))
  it('Standarddatum: heute im aktuellen Monat, sonst der 1.', () => {
    const jetzt = new Date(2026, 11, 11, 10).getTime()
    expect(standardDatum(new Date(2026, 11, 1).getTime(), jetzt)).toBe(jetzt)
    expect(standardDatum(new Date(2026, 9, 1).getTime(), jetzt)).toBe(new Date(2026, 9, 1).getTime())
  })
  it('Tag setzen behält die Uhrzeit', () => {
    expect(tagSetzen(new Date(2026, 11, 11, 14, 30).getTime(), new Date(2026, 0, 5).getTime()))
      .toBe(new Date(2026, 0, 5, 14, 30).getTime())
  })
  it('Prozent', () => expect(prozent(0.426).replace(/\s/g, ' ')).toBe('43 %'))
})

describe('Mehrere löschen', () => {
  it('Titel', () => {
    expect(loeschenTitel(1)).toBe('1 Buchung löschen?')
    expect(loeschenTitel(3)).toBe('3 Buchungen löschen?')
  })
  it('Text', () => {
    const text = loeschenText([b({ betrag: 2000 }), b({ betrag: 2520 }), b({ typ: 'Einnahme', betrag: 80000 })])
    expect(text.replace(/\s/g, ' ')).toBe('2 Ausgaben (45,20 €) und 1 Einnahme (800,00 €) werden gelöscht. Das lässt sich nicht rückgängig machen.')
    expect(loeschenText([b({})]).replace(/\s/g, ' ')).toBe('1 Ausgabe (1,00 €) wird gelöscht. Das lässt sich nicht rückgängig machen.')
  })
})

describe('Vorlagen', () => {
  it('sortiert nach Nutzung, dann Name', () => {
    const s = vorlagenSortiert([v({ name: 'Zug' }), v({ name: 'Auto', nutzungen: 0 }), v({ name: 'Miete', nutzungen: 4 })])
    expect(s.map((x) => x.name)).toEqual(['Miete', 'Auto', 'Zug'])
  })
  it('Buchung nur mit Betrag', () => {
    expect(buchungAusVorlage(v({}), 5)).toBeNull()
    const x = buchungAusVorlage(v({ betrag: 4500 }), 5)!
    expect([x.betrag, x.datum, x.titel, x.kategorie, x.dauerauftragID]).toEqual([4500, 5, 'Aral', 'Transport', null])
  })
  it('Menütext', () => {
    expect(vorlagenMenueText(v({}))).toBe('Tanken …')
    expect(vorlagenMenueText(v({ name: 'Miete', betrag: 80000 })).replace(/\s/g, ' ')).toBe('Miete · 800,00 €')
  })
  it('als Vorlage: gleichnamige wird aktualisiert, sonst neu', () => {
    const alt = v({ name: 'Aral', nutzungen: 3 })
    const e = { titel: ' Aral ', betrag: 5000, typ: 'Ausgabe' as const, kategorie: 'Transport', notiz: 'x', wiederkehrend: false }
    const neu = alsVorlage([alt], e)
    expect(neu.kennung).toBe(alt.kennung)
    expect([neu.betrag, neu.nutzungen, neu.titel, neu.notiz]).toEqual([5000, 3, 'Aral', 'x'])
    const ohneTitel = alsVorlage([alt], { ...e, titel: '' }, 7)
    expect([ohneTitel.name, ohneTitel.nutzungen, ohneTitel.erstelltAm]).toEqual(['Transport', 0, 7])
    expect(alsVorlage([alt], { ...e, typ: 'Einnahme' }).kennung).not.toBe(alt.kennung)
  })

  describe('mit Konten', () => {
    const tg = { ...neuesKonto('tagesgeld', 'Tagesgeld', 1), kennung: 'TG' }
    const dp = { ...neuesKonto('depot', 'Depot', 2), kennung: 'DP' }
    const etf = { ...neuesWertpapier('DP', 'Welt-ETF', [], 3), kennung: 'ETF' }
    const bestand = { konten: [tg, dp], wertpapiere: [etf] }

    it('Umbuchung als Vorlage: Typ, Kategorie, Konten und Name aus den Konten', () => {
      const e = { titel: '', betrag: 20000, typ: 'Einnahme' as const, kategorie: 'Gehalt', notiz: '', wiederkehrend: false,
        konto: 'GIROKONTO', gegenkonto: 'TG', ersatzName: 'Girokonto → Tagesgeld' }
      const s = alsVorlage([], e, 1)
      expect([s.name, s.typ, s.kategorie, s.konto, s.gegenkonto]).toEqual(['Girokonto → Tagesgeld', 'Ausgabe', 'Umbuchung', null, 'TG'])
      // gleicher Name, aber keine Umbuchung → eigene Vorlage
      expect(alsVorlage([s], { ...e, gegenkonto: null, typ: 'Ausgabe', ersatzName: 'Girokonto → Tagesgeld' }).kennung).not.toBe(s.kennung)
      // gleiche Umbuchung noch einmal → aktualisiert, Zielkonto geändert
      const neu = alsVorlage([s], { ...e, gegenkonto: 'DP', wertpapier: 'ETF' })
      expect([neu.kennung, neu.gegenkonto, neu.wertpapier]).toEqual([s.kennung, 'DP', 'ETF'])
    })

    it('mit Vorlage ausgefüllt: diese wird aktualisiert, ihr Name bleibt', () => {
      const etf = v({ name: 'ETF nachkaufen', titel: 'ETF-Kauf', gegenkonto: 'DP', kategorie: 'Umbuchung', nutzungen: 4 })
      const e = { titel: 'ETF-Kauf', betrag: 25000, typ: 'Ausgabe' as const, kategorie: 'Miete', notiz: '', wiederkehrend: false,
        gegenkonto: 'DP', wertpapier: 'ETF', basis: etf.kennung }
      const neu = alsVorlage([etf], e)
      expect([neu.kennung, neu.name, neu.betrag, neu.nutzungen, neu.wertpapier]).toEqual([etf.kennung, 'ETF nachkaufen', 25000, 4, 'ETF'])
      // aus einer Umbuchungs-Vorlage eine Ausgabe gemacht → Vorlage wird zur Ausgabe
      const ausgabe = alsVorlage([etf], { ...e, gegenkonto: null, wertpapier: null })
      expect([ausgabe.kennung, ausgabe.typ, ausgabe.kategorie, ausgabe.gegenkonto]).toEqual([etf.kennung, 'Ausgabe', 'Miete', null])
    })

    it('Buchung aus einer Umbuchungs-Vorlage trägt Konten und Wertpapier mit', () => {
      const x = buchungAusVorlage(v({ name: 'ETF-Sparplan', betrag: 15000, gegenkonto: 'DP', wertpapier: 'ETF', typ: 'Einnahme' }), 5, bestand)!
      expect([x.typ, x.kategorie, x.konto, x.gegenkonto, x.wertpapier]).toEqual(['Ausgabe', 'Umbuchung', undefined, 'DP', 'ETF'])
      const bar = buchungAusVorlage(v({ betrag: 500, konto: 'TG' }), 5, bestand)!
      expect([bar.konto, bar.gegenkonto]).toEqual(['TG', undefined])
    })

    it('fehlt ein Konto, wird nicht ungefragt eingetragen', () => {
      const ohneZiel = v({ betrag: 15000, gegenkonto: 'WEG' })
      expect(buchungAusVorlage(ohneZiel, 5, bestand)).toBeNull()
      expect(vorlagenKonten(ohneZiel, bestand)).toEqual({ konto: 'GIROKONTO', gegenkonto: null, wertpapier: null, vollstaendig: false })
      const archiviert = { konten: [{ ...tg, archiviert: true }], wertpapiere: [] }
      expect(buchungAusVorlage(v({ betrag: 100, konto: 'TG' }), 5, archiviert)).toBeNull()
      // fehlendes Wertpapier ist nur optional → Buchung ohne Zuordnung
      const ohnePapier = buchungAusVorlage(v({ betrag: 100, gegenkonto: 'DP', wertpapier: 'WEG' }), 5, bestand)!
      expect(ohnePapier.wertpapier).toBeUndefined()
    })
  })
})
