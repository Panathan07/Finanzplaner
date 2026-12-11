import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { FALLBACK, type BuchungsTyp, type Kategorie } from '../daten/modelle'
import {
  FALLBACK_SYMBOL,
  FARBEN,
  FARBPALETTE,
  fallbackSicherstellen,
  farbeAusHex,
  freieFarbe,
  kategorieAnlegen,
  kategorienImportieren,
  standardKategorien,
  verschieben,
} from './kategorien'

const ICONS = fileURLToPath(new URL('../../node_modules/lucide-react/dist/esm/icons/', import.meta.url))

function kat(name: string, typ: BuchungsTyp = 'Ausgabe', farbe = '#000000', symbol = 'tag'): Kategorie {
  return { id: name + '-' + typ, name, typ, symbol, farbe }
}
const namen = (l: Kategorie[]) => l.map((k) => `${k.typ[0]}:${k.name}`)

describe('Farbpalette', () => {
  it('Swift-Werte als Hex (round(x*255))', () => {
    expect(FARBPALETTE).toEqual([
      '#007AFF', '#33C759', '#FF9400', '#B052DE', '#FF2E54', '#30B0C7',
      '#5957D6', '#FF3B30', '#00C7BF', '#FFCC00', '#A3855E', '#8F8F94',
    ])
  })
  it('liest Hex in allen Schreibweisen', () => {
    expect(farbeAusHex('#FF0000')).toEqual([1, 0, 0])
    expect(farbeAusHex('ff0000')).toEqual([1, 0, 0])
    expect(farbeAusHex('#F00')).toEqual([1, 0, 0])
    expect(farbeAusHex('#GG0000')).toBeNull()
  })
})

describe('standardKategorien', () => {
  it('gleiche Namen, Typen und Reihenfolge wie Swift', () => {
    expect(namen(standardKategorien())).toEqual([
      'A:Miete', 'A:Lebensmittel', 'A:Transport', 'A:Freizeit', 'A:Abos', 'A:Versicherung', 'A:Kleidung',
      'A:Gesundheit', 'A:Sonstiges', 'E:Gehalt', 'E:Nebenjob', 'E:Geschenk', 'E:Erstattung', 'E:Sonstiges',
    ])
  })
  it('Farben wie in Swift', () => {
    const s = standardKategorien()
    expect(s.find((k) => k.name === 'Miete')!.farbe).toBe(FARBEN.blau)
    expect(s.find((k) => k.name === 'Nebenjob')!.farbe).toBe(FARBEN.mint)
    expect(s.filter((k) => k.name === FALLBACK).map((k) => k.farbe)).toEqual([FARBEN.grau, FARBEN.grau])
  })
  it('alle Symbole gibt es in lucide-react', () => {
    for (const k of standardKategorien()) expect(existsSync(ICONS + k.symbol + '.mjs'), k.symbol).toBe(true)
  })
  it('jedes Mal neue, eindeutige IDs', () => {
    const ids = [...standardKategorien(), ...standardKategorien()].map((k) => k.id)
    expect(new Set(ids).size).toBe(28)
  })
})

describe('fallbackSicherstellen', () => {
  it('ergänzt fehlendes „Sonstiges“ je Typ (erst Einnahme, dann Ausgabe)', () => {
    const l = fallbackSicherstellen([kat('Miete')])
    expect(namen(l)).toEqual(['A:Miete', 'E:Sonstiges', 'A:Sonstiges'])
    expect(l[1].symbol).toBe(FALLBACK_SYMBOL)
    expect(l[1].farbe).toBe(FARBEN.grau)
  })
  it('lässt vorhandene unverändert', () => {
    const s = standardKategorien()
    expect(fallbackSicherstellen(s)).toEqual(s)
  })
})

describe('kategorienImportieren', () => {
  it('ersetzen: Ausgaben zuerst, Auffang ergänzt, neu = Anzahl der Datei', () => {
    const r = kategorienImportieren(standardKategorien(), [kat('Lohn', 'Einnahme'), kat('Kino')], true)
    expect(namen(r.liste)).toEqual(['A:Kino', 'E:Lohn', 'E:Sonstiges', 'A:Sonstiges'])
    expect(r.neu).toBe(2)
    expect(r.geaendert).toBe(0)
  })
  it('ergänzen: gleichnamige (Groß/klein egal, gleicher Typ) bekommen Symbol und Farbe', () => {
    const alle = [kat('Miete', 'Ausgabe', '#111111', 'house'), kat('Gehalt', 'Einnahme')]
    const r = kategorienImportieren(
      alle,
      [kat('MIETE', 'Ausgabe', '#222222', 'building'), kat('Miete', 'Einnahme'), kat('Kino')],
      false,
    )
    expect(namen(r.liste)).toEqual(['A:Miete', 'A:Kino', 'E:Gehalt', 'E:Miete'])
    expect(r.liste[0]).toEqual({ ...alle[0], symbol: 'building', farbe: '#222222' })
    expect(r).toMatchObject({ neu: 2, geaendert: 1 })
    expect(alle[0].farbe).toBe('#111111') // Eingabe unverändert
  })
})

describe('verschieben', () => {
  const alle = [kat('A1'), kat('E1', 'Einnahme'), kat('A2'), kat('E2', 'Einnahme')]
  it('tauscht innerhalb des Typs und ordnet Ausgaben zuerst', () => {
    expect(namen(verschieben(alle, 'A2-Ausgabe', -1))).toEqual(['A:A2', 'A:A1', 'E:E1', 'E:E2'])
    expect(namen(verschieben(alle, 'E1-Einnahme', 1))).toEqual(['A:A1', 'A:A2', 'E:E2', 'E:E1'])
  })
  it('am Rand oder unbekannt → unverändert', () => {
    expect(verschieben(alle, 'A1-Ausgabe', -1)).toBe(alle)
    expect(verschieben(alle, 'E2-Einnahme', 1)).toBe(alle)
    expect(verschieben(alle, 'gibts-nicht', 1)).toBe(alle)
  })
})

describe('freieFarbe', () => {
  it('erste noch nicht benutzte Palettenfarbe', () => {
    expect(freieFarbe([])).toBe(FARBEN.blau)
    expect(freieFarbe([kat('x', 'Ausgabe', FARBEN.blau), kat('y', 'Ausgabe', FARBEN.orange)])).toBe(FARBEN.gruen)
  })
  it('fast gleiche Farbe (Abstand < 0,05) gilt als benutzt', () => {
    expect(freieFarbe([kat('x', 'Ausgabe', '#017BFE')])).toBe(FARBEN.gruen)
    expect(freieFarbe([kat('x', 'Ausgabe', '#0A7AFF')])).toBe(FARBEN.gruen) // 10/255 ≈ 0,039
    expect(freieFarbe([kat('x', 'Ausgabe', '#107AFF')])).toBe(FARBEN.blau) // 16/255 ≈ 0,063
  })
  it('nur Farben des Typs zählen, wenn ein Typ angegeben ist', () => {
    const s = standardKategorien()
    expect(freieFarbe(s, 'Ausgabe')).toBe(FARBEN.mint)
    expect(freieFarbe(s, 'Einnahme')).toBe(FARBEN.blau)
    expect(freieFarbe(s)).toBe(FARBEN.gelb)
  })
  it('alle vergeben → Palette[Anzahl % 12]', () => {
    const voll = FARBPALETTE.map((f, i) => kat('k' + i, 'Ausgabe', f))
    expect(freieFarbe(voll)).toBe(FARBPALETTE[0])
    expect(freieFarbe([...voll, kat('x', 'Ausgabe', FARBEN.rot)])).toBe(FARBPALETTE[1])
  })
  it('kategorieAnlegen hängt mit freier Farbe an', () => {
    const l = kategorieAnlegen(standardKategorien(), 'Kinder', 'baby', 'Ausgabe')
    expect(l.at(-1)).toMatchObject({ name: 'Kinder', typ: 'Ausgabe', symbol: 'baby', farbe: FARBEN.mint })
  })
})
