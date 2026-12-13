import { describe, expect, it } from 'vitest'
import { FALLBACK, type Buchung, type BuchungsTyp, type Dauerauftrag, type Kategorie, type Vorlage } from '../daten/modelle'
import {
  anzahlProKategorie, buchungenText, farbenGleich, kategorieEntfernen, kategorieLoeschen, kategorieSichern, kategorieSpeichern,
  nameDoppelt, umbenennen,
  verschiebenNach,
} from './kategorien'

function kat(name: string, typ: BuchungsTyp = 'Ausgabe', id = name + typ): Kategorie {
  return { id, name, typ, symbol: 'tag', farbe: '#007AFF' }
}

function buchung(kennung: string, kategorie: string, typ: BuchungsTyp = 'Ausgabe'): Buchung {
  return { kennung, titel: '', betrag: 100, datum: 0, typ, kategorie, notiz: '', wiederkehrend: false, dauerauftragID: null }
}

function auftrag(kennung: string, kategorie: string, typ: BuchungsTyp = 'Ausgabe'): Dauerauftrag {
  return {
    kennung, titel: '', betrag: 100, typ, kategorie, notiz: '', start: 0, intervall: 1, einheit: 'monate',
    endeArt: 'nie', ende: 0, anzahl: 0, pausiert: false, gebuchtBis: null, erstelltAm: 0,
  }
}

function vorlage(kennung: string, kategorie: string, typ: BuchungsTyp = 'Ausgabe'): Vorlage {
  return { kennung, name: '', titel: '', betrag: null, typ, kategorie, notiz: '', wiederkehrend: false, nutzungen: 0, erstelltAm: 0 }
}

const liste = [kat('Miete'), kat('Freizeit'), kat(FALLBACK), kat('Gehalt', 'Einnahme'), kat(FALLBACK, 'Einnahme')]

describe('nameDoppelt', () => {
  it('prüft nur den eigenen Typ, ohne sich selbst, Groß-/Kleinschreibung egal', () => {
    expect(nameDoppelt(liste, 'Ausgabe', ' miete ')).toBe(true)
    expect(nameDoppelt(liste, 'Einnahme', 'Miete')).toBe(false)
    expect(nameDoppelt(liste, 'Ausgabe', 'MIETE', 'MieteAusgabe')).toBe(false)
  })
})

describe('umbenennen', () => {
  const daten = {
    buchungen: [buchung('1', 'Miete'), buchung('2', 'Freizeit'), buchung('3', 'Miete', 'Einnahme')],
    auftraege: [auftrag('a', 'Miete'), auftrag('b', 'Miete', 'Einnahme')],
    vorlagen: [vorlage('v', 'Miete'), vorlage('w', 'Freizeit')],
  }

  it('ändert Buchungen, Daueraufträge und Vorlagen des Typs mit dem alten Namen', () => {
    const u = umbenennen(daten, 'Ausgabe', 'Miete', 'Wohnen')
    expect(u.buchungen.map((b) => [b.kennung, b.kategorie])).toEqual([['1', 'Wohnen']])
    expect(u.auftraege.map((a) => [a.kennung, a.kategorie])).toEqual([['a', 'Wohnen']])
    expect(u.vorlagen.map((v) => [v.kennung, v.kategorie])).toEqual([['v', 'Wohnen']])
    expect(daten.buchungen[0].kategorie).toBe('Miete')   // Eingabe bleibt unverändert
  })

  it('gleicher Name → nichts zu tun', () => {
    expect(umbenennen(daten, 'Ausgabe', 'Miete', 'Miete')).toEqual({ buchungen: [], auftraege: [], vorlagen: [] })
  })

  it('Löschen = auf „Sonstiges“ umbenennen', () => {
    const u = umbenennen(daten, 'Ausgabe', 'Freizeit', FALLBACK)
    expect(u.buchungen.map((b) => b.kennung)).toEqual(['2'])
    expect(u.vorlagen.map((v) => v.kategorie)).toEqual([FALLBACK])
  })
})

describe('kategorieSpeichern', () => {
  it('ändert eine bestehende und meldet die Umbenennung', () => {
    const r = kategorieSpeichern(liste, liste[0], 'Ausgabe', { name: ' Wohnen ', symbol: 'house', farbe: '#ff0000' })
    expect(r.liste[0]).toMatchObject({ id: 'MieteAusgabe', name: 'Wohnen', symbol: 'house', farbe: '#FF0000' })
    expect(r.umbenannt).toEqual({ alt: 'Miete', neu: 'Wohnen' })
    expect(r.liste).toHaveLength(liste.length)
  })

  it('ohne Namensänderung keine Umbenennung', () => {
    expect(kategorieSpeichern(liste, liste[0], 'Ausgabe', { name: 'Miete', symbol: 'x', farbe: '#000000' }).umbenannt).toBeNull()
  })

  it('„Sonstiges“ behält seinen Namen', () => {
    const r = kategorieSpeichern(liste, liste[2], 'Ausgabe', { name: 'Anderes', symbol: 'x', farbe: '#000000' })
    expect(r.kategorie.name).toBe(FALLBACK)
    expect(r.umbenannt).toBeNull()
  })

  it('legt eine neue an', () => {
    const r = kategorieSpeichern(liste, null, 'Einnahme', { name: 'Zinsen', symbol: 'percent', farbe: '#34c759' })
    expect(r.liste).toHaveLength(liste.length + 1)
    expect(r.kategorie).toMatchObject({ name: 'Zinsen', typ: 'Einnahme', symbol: 'percent', farbe: '#34C759' })
    expect(r.kategorie.id).toMatch(/^[0-9A-F-]{36}$/)
  })
})

describe('kategorieLoeschen', () => {
  it('löscht, aber nie „Sonstiges“', () => {
    expect(kategorieLoeschen(liste, 'MieteAusgabe').map((k) => k.name)).not.toContain('Miete')
    expect(kategorieLoeschen(liste, FALLBACK + 'Ausgabe')).toBe(liste)
    expect(kategorieLoeschen(liste, 'gibtsnicht')).toBe(liste)
  })
})

describe('verschiebenNach', () => {
  it('setzt innerhalb des Typs um, Ausgaben vor Einnahmen', () => {
    const r = verschiebenNach(liste, 'MieteAusgabe', 2)
    expect(r.map((k) => k.id)).toEqual(['FreizeitAusgabe', FALLBACK + 'Ausgabe', 'MieteAusgabe', 'GehaltEinnahme', FALLBACK + 'Einnahme'])
    const e = verschiebenNach(liste, FALLBACK + 'Einnahme', 0)
    expect(e.map((k) => k.id).slice(3)).toEqual([FALLBACK + 'Einnahme', 'GehaltEinnahme'])
  })

  it('begrenzt das Ziel und lässt unbekannte unverändert', () => {
    expect(verschiebenNach(liste, 'MieteAusgabe', 99).map((k) => k.id)[2]).toBe('MieteAusgabe')
    expect(verschiebenNach(liste, 'MieteAusgabe', 0)).toBe(liste)
    expect(verschiebenNach(liste, 'x', 1)).toBe(liste)
  })
})

describe('Hilfen', () => {
  it('zählt Buchungen pro Typ und Name', () => {
    const m = anzahlProKategorie([buchung('1', 'Miete'), buchung('2', 'Miete'), buchung('3', 'Miete', 'Einnahme')])
    expect(m.get('Ausgabe|Miete')).toBe(2)
    expect(m.get('Einnahme|Miete')).toBe(1)
    expect(buchungenText(1)).toBe('1 Buchung')
    expect(buchungenText(0)).toBe('0 Buchungen')
  })

  it('vergleicht Farben mit Toleranz', () => {
    expect(farbenGleich('#007AFF', '#007aff')).toBe(true)
    expect(farbenGleich('#007AFF', '#027BFE')).toBe(true)
    expect(farbenGleich('#007AFF', '#34C759')).toBe(false)
    expect(farbenGleich('#007AFF', 'kaputt')).toBe(false)
  })
})

describe('kategorieSichern / kategorieEntfernen (ein Änderungssatz)', () => {
  const bestand = {
    kategorien: liste,
    buchungen: [buchung('1', 'Miete'), buchung('2', 'Freizeit')],
    auftraege: [auftrag('a', 'Miete')],
    vorlagen: [vorlage('v', 'Miete')],
  }

  it('Umbenennen: Liste und alle betroffenen Einträge zusammen', () => {
    const r = kategorieSichern(bestand, liste[0], 'Ausgabe', { name: 'Wohnen', symbol: 'house', farbe: '#ff0000' })
    expect(r.kategorie.name).toBe('Wohnen')
    expect(r.aenderung.kategorien?.[0].name).toBe('Wohnen')
    expect(r.aenderung.sichern?.buchungen?.map((b) => [b.kennung, b.kategorie])).toEqual([['1', 'Wohnen']])
    expect(r.aenderung.sichern?.auftraege?.[0].kategorie).toBe('Wohnen')
    expect(r.aenderung.sichern?.vorlagen?.[0].kategorie).toBe('Wohnen')
  })

  it('nur Farbe geändert: nur die Liste', () => {
    const r = kategorieSichern(bestand, liste[0], 'Ausgabe', { name: 'Miete', symbol: 'tag', farbe: '#ff0000' })
    expect(r.aenderung.sichern).toBeUndefined()
    expect(r.aenderung.kategorien?.[0].farbe).toBe('#FF0000')
  })

  it('Löschen: Einträge wandern nach „Sonstiges“, Kategorie fällt weg', () => {
    const a = kategorieEntfernen(bestand, liste[0])
    expect(a.kategorien?.some((k) => k.name === 'Miete')).toBe(false)
    expect(a.sichern?.buchungen?.map((b) => b.kategorie)).toEqual([FALLBACK])
    expect(a.sichern?.auftraege?.[0].kategorie).toBe(FALLBACK)
  })

  it('„Sonstiges“ lässt sich nicht entfernen', () => {
    expect(kategorieEntfernen(bestand, liste[2])).toEqual({})
  })
})
