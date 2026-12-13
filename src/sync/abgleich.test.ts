import { describe, expect, it } from 'vitest'
import type { Buchung, Dauerauftrag, Kategorie } from '../daten/modelle'
import {
  datenAuffuellen, fuerDatei, GRABSTEIN_AUFBEWAHRUNG, leererStand, SCHEMA, SchemaFehler, zusammenfuehren, type SyncDaten,
} from './abgleich'

const JETZT = new Date(2026, 11, 11, 12).getTime()

function b(kennung: string, teil: Partial<Buchung> = {}): Buchung {
  return {
    kennung, titel: kennung, betrag: 1000, datum: new Date(2026, 11, 1).getTime(), typ: 'Ausgabe',
    kategorie: 'Sonstiges', notiz: '', wiederkehrend: false, dauerauftragID: null, ...teil,
  }
}

function a(kennung: string, teil: Partial<Dauerauftrag> = {}): Dauerauftrag {
  return {
    kennung, titel: 'Miete', betrag: 41500, typ: 'Ausgabe', kategorie: 'Miete', notiz: '',
    start: new Date(2026, 0, 1).getTime(), intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 12,
    pausiert: false, gebuchtBis: null, erstelltAm: 0, ...teil,
  }
}

function k(id: string, name: string, teil: Partial<Kategorie> = {}): Kategorie {
  return { id, name, typ: 'Ausgabe', symbol: 'house', farbe: '#007AFF', ...teil }
}

function stand(buchungen: Buchung[] = [], teil: Partial<SyncDaten> = {}): SyncDaten {
  return { ...leererStand(), buchungen: Object.fromEntries(buchungen.map((x) => [x.kennung, x])), ...teil }
}

const titel = (d: SyncDaten) => Object.keys(d.buchungen).sort()

describe('Abgleich – Grundregeln', () => {
  it('neue Einträge beider Seiten kommen zusammen', () => {
    const basis = stand([b('A')])
    const r = zusammenfuehren(basis, stand([b('A'), b('L')]), stand([b('A'), b('D')]), true, JETZT)
    expect(titel(r)).toEqual(['A', 'D', 'L'])
  })

  it('Änderung nur auf einer Seite gilt', () => {
    const basis = stand([b('A'), b('B')])
    const lokal = stand([b('A', { betrag: 2000 }), b('B')])
    const datei = stand([b('A'), b('B', { titel: 'neu' })])
    const r = zusammenfuehren(basis, lokal, datei, true, JETZT)
    expect(r.buchungen.A.betrag).toBe(2000)
    expect(r.buchungen.B.titel).toBe('neu')
  })

  it('beide geändert → lokale Version gewinnt', () => {
    const basis = stand([b('A')])
    const r = zusammenfuehren(basis, stand([b('A', { betrag: 1 })]), stand([b('A', { betrag: 2 })]), true, JETZT)
    expect(r.buchungen.A.betrag).toBe(1)
  })

  it('Fehlen allein löscht nie (veraltete Datei)', () => {
    // Datei vom anderen Gerät ist veraltet und kennt X noch nicht – X darf nicht verschwinden
    const basis = stand([b('A'), b('X')])
    const r = zusammenfuehren(basis, stand([b('A'), b('X')]), stand([b('A')]), true, JETZT)
    expect(titel(r)).toEqual(['A', 'X'])
  })

  it('lokale Löschung wird erkannt und als Grabstein weitergegeben', () => {
    const basis = stand([b('A'), b('B')])
    const r = zusammenfuehren(basis, stand([b('A')]), stand([b('A'), b('B')]), true, JETZT)
    expect(titel(r)).toEqual(['A'])
    expect(r.geloescht.B).toBe(JETZT)
  })

  it('Grabstein aus der Datei löscht lokal', () => {
    const basis = stand([b('A'), b('B')])
    const datei = stand([b('A')], { geloescht: { B: JETZT - 1000 } })
    const r = zusammenfuehren(basis, stand([b('A'), b('B')]), datei, true, JETZT)
    expect(titel(r)).toEqual(['A'])
    expect(r.geloescht.B).toBe(JETZT - 1000)
  })

  it('Grabstein + lokal seit der Basis geändert → Eintrag bleibt (wiederbelebt), Grabstein weg', () => {
    const basis = stand([b('B')])
    const datei = stand([], { geloescht: { B: JETZT - 1000 } })
    const r = zusammenfuehren(basis, stand([b('B', { betrag: 5 })]), datei, true, JETZT)
    expect(r.buchungen.B.betrag).toBe(5)
    expect(r.geloescht.B).toBeUndefined()
  })

  it('alte Grabsteine werden nach einem Jahr aufgeräumt', () => {
    const datei = stand([], { geloescht: { ALT: JETZT - GRABSTEIN_AUFBEWAHRUNG - 1, NEU: JETZT - 1000 } })
    const r = zusammenfuehren(stand(), stand(), datei, true, JETZT)
    expect(Object.keys(r.geloescht)).toEqual(['NEU'])
  })

  it('ohne lokale Löschungen (Konfliktversion / Wiederherstellen) verschwindet nichts', () => {
    const basis = stand([b('A'), b('B')])
    const r = zusammenfuehren(basis, stand([b('A')]), stand([b('A')]), false, JETZT)
    expect(r.geloescht.B).toBeUndefined()
  })
})

describe('Abgleich – Daueraufträge', () => {
  it('gebuchtBis wird nie zurückgedreht', () => {
    const basis = stand([], { auftraege: { M: a('M', { gebuchtBis: 100 }) } })
    const lokal = stand([], { auftraege: { M: a('M', { gebuchtBis: 300, betrag: 1 }) } })
    const datei = stand([], { auftraege: { M: a('M', { gebuchtBis: 200, betrag: 2 }) } })
    const r = zusammenfuehren(basis, lokal, datei, true, JETZT)
    expect(r.auftraege.M.gebuchtBis).toBe(300)
    expect(r.auftraege.M.betrag).toBe(1)
    const r2 = zusammenfuehren(basis, datei, lokal, true, JETZT)
    expect(r2.auftraege.M.gebuchtBis).toBe(300)
  })
})

describe('Abgleich – erster Abgleich', () => {
  it('gleiche Buchungen werden am Inhalt erkannt (keine Duplikate)', () => {
    const lokal = stand([b('LOKAL-1', { titel: 'Rewe', betrag: 1250 })])
    const datei = stand([b('DATEI-1', { titel: 'rewe', betrag: 1250, datum: new Date(2026, 11, 1, 18).getTime() })])
    const r = zusammenfuehren(null, lokal, datei, true, JETZT)
    expect(titel(r)).toEqual(['DATEI-1'])
    expect(r.buchungen['DATEI-1'].kennung).toBe('DATEI-1')
  })

  it('Daueraufträge werden zugeordnet und Verweise mitgezogen', () => {
    const lokal = stand([b('X', { dauerauftragID: 'AL' })], { auftraege: { AL: a('AL') } })
    const datei = stand([], { auftraege: { AD: a('AD') } })
    const r = zusammenfuehren(null, lokal, datei, true, JETZT)
    expect(Object.keys(r.auftraege)).toEqual(['AD'])
    expect(r.buchungen.X.dauerauftragID).toBe('AD')
  })
})

describe('Abgleich – Kategorien', () => {
  it('gleichnamige Kategorien werden zusammengefasst, kleinere Kennung gewinnt, Verlierer bekommt Grabstein', () => {
    const lokal = stand([], { kategorien: [k('BBB', 'Miete')] })
    const datei = stand([], { kategorien: [k('AAA', 'miete')] })
    const r = zusammenfuehren(null, lokal, datei, true, JETZT)
    expect(r.kategorien.map((x) => x.id)).toEqual(['AAA'])
    expect(r.geloescht.BBB).toBe(JETZT)
  })

  it('zwei Geräte konvergieren auf dieselbe Liste', () => {
    const mac = stand([], { kategorien: [k('M1', 'Miete'), k('M2', 'Essen')] })
    const handy = stand([], { kategorien: [k('H1', 'Miete'), k('H2', 'Kino')] })
    const nachMac = zusammenfuehren(null, mac, leererStand(), true, JETZT)
    const nachHandy = zusammenfuehren(null, handy, nachMac, true, JETZT)
    const macWieder = zusammenfuehren(nachMac, nachMac, nachHandy, true, JETZT)
    const ids = (d: SyncDaten) => d.kategorien.map((x) => x.id).sort()
    expect(ids(macWieder)).toEqual(ids(nachHandy))
    expect(ids(nachHandy)).toEqual(['H1', 'H2', 'M2'])
  })

  it('Ausgaben zuerst, dann Einnahmen', () => {
    const lokal = stand([], { kategorien: [k('E', 'Gehalt', { typ: 'Einnahme' }), k('A', 'Miete')] })
    const r = zusammenfuehren(null, lokal, leererStand(), true, JETZT)
    expect(r.kategorien.map((x) => x.typ)).toEqual(['Ausgabe', 'Einnahme'])
  })
})

describe('Abgleich – zwei Geräte nacheinander', () => {
  it('Mac fügt hinzu, iPhone liest veraltet und schreibt, am Ende haben alle alles', () => {
    let datei = stand([b('A')])
    let basisMac = datei, basisHandy = datei
    let mac = stand([b('A')]), handy = stand([b('A')])

    // Mac fügt M hinzu und gleicht ab
    mac = stand([b('A'), b('M')])
    const dateiMitM = zusammenfuehren(basisMac, mac, datei, true, JETZT)
    basisMac = mac = dateiMitM

    // iPhone sieht noch die alte Datei (iCloud-Verzögerung), fügt H hinzu und schreibt
    handy = stand([b('A'), b('H')])
    const dateiVomHandy = zusammenfuehren(basisHandy, handy, datei, true, JETZT)
    basisHandy = handy = dateiVomHandy
    datei = dateiVomHandy                                 // überschreibt die Mac-Version (ohne M)

    // Mac gleicht ab: M darf nicht verloren gehen
    mac = zusammenfuehren(basisMac, mac, datei, true, JETZT)
    basisMac = datei = mac
    expect(titel(mac)).toEqual(['A', 'H', 'M'])

    // iPhone gleicht ab
    handy = zusammenfuehren(basisHandy, handy, datei, true, JETZT)
    expect(titel(handy)).toEqual(['A', 'H', 'M'])
  })

  it('Löschung auf einem Gerät kommt auf dem anderen an und bleibt gelöscht', () => {
    const start = stand([b('A'), b('B')])
    const handyNachLoeschen = zusammenfuehren(start, stand([b('A')]), start, true, JETZT)
    const mac = zusammenfuehren(start, start, handyNachLoeschen, true, JETZT)
    expect(titel(mac)).toEqual(['A'])
    // nächster Abgleich des Macs mit sich selbst als Basis: B taucht nicht wieder auf
    const nochmal = zusammenfuehren(mac, mac, handyNachLoeschen, true, JETZT)
    expect(titel(nochmal)).toEqual(['A'])
  })
})

describe('Abgleich – Konten', () => {
  const konto = (kennung: string, name: string) => ({
    kennung, name, art: 'tagesgeld' as const, startSaldo: 0, startDatum: null, erkennung: [], zinssatz: null, ziel: null,
    farbe: '#34C759', archiviert: false, erstelltAm: 0,
  })

  it('übernimmt neue Konten und Änderungen von beiden Seiten', () => {
    const basis = stand([], { konten: { T: konto('T', 'Tagesgeld') } })
    const lokal = stand([], { konten: { T: { ...konto('T', 'Tagesgeld'), startSaldo: 500 } } })
    const datei = stand([], { konten: { T: konto('T', 'Tagesgeld'), B: konto('B', 'Bargeld') } })
    const z = zusammenfuehren(basis, lokal, datei, true, JETZT)
    expect(z.konten!.T.startSaldo).toBe(500)
    expect(Object.keys(z.konten!).sort()).toEqual(['B', 'T'])
  })

  it('verliert keine Konten, wenn eine ältere App-Version die Datei ohne Konten geschrieben hat', () => {
    const basis = stand([], { konten: { T: konto('T', 'Tagesgeld') } })
    const lokal = stand([], { konten: { T: konto('T', 'Tagesgeld') } })
    const roh: Record<string, unknown> = { ...stand() }
    delete roh.konten
    const alteDatei = datenAuffuellen(roh)
    expect(Object.keys(zusammenfuehren(basis, lokal, alteDatei, true, JETZT).konten!)).toEqual(['T'])
  })

  it('löscht ein Konto per Grabstein', () => {
    const basis = stand([], { konten: { T: konto('T', 'Tagesgeld') } })
    const z = zusammenfuehren(basis, stand(), basis, true, JETZT)
    expect(z.konten).toEqual({})
    expect(z.geloescht.T).toBe(JETZT)
  })
})

describe('Abgleich – Depot', () => {
  const papier = (kennung: string, name: string) => ({
    kennung, depot: 'D', name, isin: null, wkn: null, art: 'etf' as const, waehrung: 'EUR', farbe: '#AF52DE', archiviert: false, erstelltAm: 0,
  })
  const wert = (wp: string, datum: number, cent: number) => ({
    kennung: `${wp}|${datum}`, wertpapier: wp, datum, wert: cent, stueck: null, kurs: null, quelle: 'hand' as const,
  })

  it('führt Wertpapiere und Bewertungen beider Seiten zusammen', () => {
    const basis = stand([], { wertpapiere: { W: papier('W', 'World') } })
    const lokal = stand([], { wertpapiere: { W: { ...papier('W', 'MSCI World') } }, bewertungen: { 'W|1': wert('W', 1, 1000) } })
    const datei = stand([], { wertpapiere: { W: papier('W', 'World'), A: papier('A', 'Apple') }, bewertungen: { 'W|2': wert('W', 2, 1200) } })
    const z = zusammenfuehren(basis, lokal, datei, true, JETZT)
    expect(z.wertpapiere!.W.name).toBe('MSCI World')
    expect(Object.keys(z.wertpapiere!).sort()).toEqual(['A', 'W'])
    expect(Object.keys(z.bewertungen!).sort()).toEqual(['W|1', 'W|2'])
  })

  it('verliert kein Depot, wenn eine ältere App-Version die Datei geschrieben hat', () => {
    const lokal = stand([], { wertpapiere: { W: papier('W', 'World') }, bewertungen: { 'W|1': wert('W', 1, 1000) } })
    const roh: Record<string, unknown> = { ...stand() }
    delete roh.wertpapiere
    delete roh.bewertungen
    const alteDatei = datenAuffuellen(roh)
    const z = zusammenfuehren(lokal, lokal, alteDatei, true, JETZT)
    expect(Object.keys(z.wertpapiere!)).toEqual(['W'])
    expect(Object.keys(z.bewertungen!)).toEqual(['W|1'])
  })

  it('löscht eine Bewertung per Grabstein', () => {
    const basis = stand([], { bewertungen: { 'W|1': wert('W', 1, 1000) } })
    const z = zusammenfuehren(basis, stand(), basis, true, JETZT)
    expect(z.bewertungen).toEqual({})
    expect(z.geloescht['W|1']).toBe(JETZT)
  })
})

describe('Abgleich – Schema der Sync-Datei', () => {
  it('ergänzt fehlende Arten und lässt Unbekanntes weg', () => {
    const d = datenAuffuellen({ buchungen: { A: 1 }, kategorien: [], fremd: true, geloescht: { X: 5 } })
    expect(Object.keys(d).sort()).toEqual(['auftraege', 'bewertungen', 'buchungen', 'geloescht', 'kategorien', 'konten', 'vorlagen', 'wertpapiere'])
    expect(d.geloescht).toEqual({ X: 5 })
    expect(datenAuffuellen(null)).toEqual(leererStand())
  })
  it('schreibt die Schema-Version mit und liest sie wieder', () => {
    const datei = fuerDatei(leererStand())
    expect(datei.schema).toBe(SCHEMA)
    expect(datenAuffuellen(datei)).toEqual(leererStand())
  })
  it('übernimmt nichts aus einer Datei einer neueren App-Version', () => {
    expect(() => datenAuffuellen({ ...leererStand(), schema: SCHEMA + 1 })).toThrow(SchemaFehler)
  })
})
