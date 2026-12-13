import { describe, expect, it } from 'vitest'
import type { Buchung, Dauerauftrag } from '../daten/modelle'
import {
  dauerauftragLoeschen, dauerauftragSichern, faelligEintragen, fortsetzenUndEintragen, pausieren, type AuftragFelder,
} from './dauerauftraege'

const tag = (j: number, m: number, t: number) => new Date(j, m - 1, t).getTime()
const iso = (x: number) => new Date(x).toLocaleDateString('sv-SE')
const JETZT = tag(2026, 4, 15) + 10 * 3600_000   // 15.04.2026, 10 Uhr

function felder(teil: Partial<AuftragFelder> = {}): AuftragFelder {
  return {
    titel: 'Miete', betrag: 50000, typ: 'Ausgabe', kategorie: 'Wohnen', notiz: '',
    start: tag(2026, 1, 1) + 5000, intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 0,
    konto: null, gegenkonto: null, wertpapier: null, ...teil,
  }
}

function auftrag(teil: Partial<Dauerauftrag> = {}): Dauerauftrag {
  return { kennung: 'A1', ...felder(), start: tag(2026, 1, 1), pausiert: false, gebuchtBis: null, erstelltAm: 0, ...teil }
}

function buchung(kennung: string, dauerauftragID: string | null, teil: Partial<Buchung> = {}): Buchung {
  return {
    kennung, titel: 'Miete', betrag: 50000, datum: tag(2026, 1, 1), typ: 'Ausgabe', kategorie: 'Wohnen',
    notiz: '', wiederkehrend: false, dauerauftragID, ...teil,
  }
}

describe('dauerauftragSichern', () => {
  it('neuer Auftrag mit Nachbuchen: Auftrag und vergangene Termine in einem Satz', () => {
    const { aenderung, auftrag: a } = dauerauftragSichern({ buchungen: [], bewertungen: [] }, null,
      { felder: felder(), pausiert: false, nachbuchen: true, aufBisherige: false }, JETZT)
    expect(a.start).toBe(tag(2026, 1, 1))   // auf Tagesanfang gesetzt
    expect(aenderung.sichern?.auftraege).toEqual([a])
    expect(aenderung.sichern?.buchungen?.map((b) => iso(b.datum))).toEqual(['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01'])
    expect(a.gebuchtBis).toBe(tag(2026, 4, 1))
  })

  it('neuer Auftrag ohne Nachbuchen: vergangene Termine gelten als erledigt', () => {
    const { aenderung, auftrag: a } = dauerauftragSichern({ buchungen: [], bewertungen: [] }, null,
      { felder: felder(), pausiert: false, nachbuchen: false, aufBisherige: false }, JETZT)
    expect(aenderung.sichern?.buchungen).toEqual([])
    expect(a.gebuchtBis).toBe(tag(2026, 4, 1))
  })

  it('Bearbeiten mit „auf bisherige übertragen“ korrigiert die eingetragenen Buchungen', () => {
    const alt = auftrag({ gebuchtBis: tag(2026, 4, 1) })
    const buchungen = [buchung('B1', 'A1'), buchung('B2', 'A1', { datum: tag(2026, 2, 1) }), buchung('X', null)]
    const r = dauerauftragSichern({ buchungen, bewertungen: [] }, alt,
      { felder: felder({ betrag: 52000 }), pausiert: false, nachbuchen: true, aufBisherige: true }, JETZT)
    expect(r.auftrag.kennung).toBe('A1')
    expect(r.aenderung.sichern?.buchungen?.map((b) => [b.kennung, b.betrag])).toEqual([['B1', 52000], ['B2', 52000]])
  })

  it('Bearbeiten ohne Übertragen lässt Buchungen unverändert', () => {
    const r = dauerauftragSichern({ buchungen: [buchung('B1', 'A1')], bewertungen: [] }, auftrag({ gebuchtBis: tag(2026, 4, 1) }),
      { felder: felder({ betrag: 52000 }), pausiert: false, nachbuchen: true, aufBisherige: false }, JETZT)
    expect(r.aenderung.sichern?.buchungen).toEqual([])
  })

  it('Pausieren im Formular trägt nichts ein', () => {
    const r = dauerauftragSichern({ buchungen: [], bewertungen: [] }, auftrag({ gebuchtBis: tag(2026, 1, 1) }),
      { felder: felder(), pausiert: true, nachbuchen: true, aufBisherige: false }, JETZT)
    expect(r.auftrag.pausiert).toBe(true)
    expect(r.aenderung.sichern?.buchungen).toEqual([])
  })
})

describe('dauerauftragLoeschen', () => {
  const buchungen = [buchung('B1', 'a1'), buchung('B2', 'A1'), buchung('X', null)]
  it('mit Buchungen: auch die daraus entstandenen (Groß-/Kleinschreibung egal)', () => {
    expect(dauerauftragLoeschen({ buchungen }, auftrag(), true)).toEqual({ loeschen: { auftraege: ['A1'], buchungen: ['B1', 'B2'] } })
  })
  it('ohne Buchungen: nur der Auftrag', () => {
    expect(dauerauftragLoeschen({ buchungen }, auftrag(), false)).toEqual({ loeschen: { auftraege: ['A1'], buchungen: [] } })
  })
})

describe('fortsetzen und pausieren', () => {
  it('Fortsetzen überspringt verpasste Termine und trägt den heutigen ein', () => {
    const heute = tag(2026, 4, 1) + 3600_000
    const a = auftrag({ pausiert: true, gebuchtBis: tag(2026, 1, 1) })
    const r = fortsetzenUndEintragen({ bewertungen: [] }, a, heute)
    expect(r.sichern?.auftraege?.[0].pausiert).toBe(false)
    expect(r.sichern?.buchungen?.map((b) => iso(b.datum))).toEqual(['2026-04-01'])
    expect(r.sichern?.auftraege?.[0].gebuchtBis).toBe(tag(2026, 4, 1))
  })
  it('Pausieren setzt nur den Schalter', () => {
    expect(pausieren(auftrag()).sichern?.auftraege?.[0]).toEqual({ ...auftrag(), pausiert: true })
  })
})

describe('faelligEintragen', () => {
  it('leer, wenn nichts fällig ist', () => {
    expect(faelligEintragen([auftrag({ gebuchtBis: tag(2026, 4, 1) })], [], JETZT)).toEqual({})
  })
  it('Buchungen und fortgeschriebene Aufträge in einem Satz', () => {
    const r = faelligEintragen([auftrag({ gebuchtBis: tag(2026, 2, 1) })], [], JETZT)
    expect(r.sichern?.buchungen).toHaveLength(2)
    expect(r.sichern?.auftraege?.[0].gebuchtBis).toBe(tag(2026, 4, 1))
  })
})
