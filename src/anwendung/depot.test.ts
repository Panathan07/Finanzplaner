import { describe, expect, it } from 'vitest'
import type { Bewertung, Buchung, Wertpapier } from '../daten/modelle'
import { kategorieUmwandeln, wertpapierLoeschen } from './depot'

const papier = (kennung: string): Wertpapier => ({
  kennung, depot: 'D1', name: kennung, isin: null, wkn: null, art: 'etf', waehrung: 'EUR', farbe: '#007AFF', archiviert: false, erstelltAm: 0,
})
const wert = (kennung: string, wertpapier: string): Bewertung => ({ kennung, wertpapier, datum: 0, wert: 10000, stueck: null, kurs: null, quelle: 'hand' })

describe('wertpapierLoeschen', () => {
  it('entfernt das Papier und seine Werte in einem Satz', () => {
    const r = wertpapierLoeschen({ wertpapiere: [papier('W1'), papier('W2')], bewertungen: [wert('1', 'W1'), wert('2', 'W2')] }, 'W1')
    expect(r.wertpapiere?.map((w) => w.kennung)).toEqual(['W2'])
    expect(r.bewertungen?.map((b) => b.kennung)).toEqual(['2'])
  })
  it('ändert die Werte nicht, wenn es keine gibt', () => {
    const r = wertpapierLoeschen({ wertpapiere: [papier('W1')], bewertungen: [wert('2', 'W2')] }, 'W1')
    expect(r.wertpapiere).toEqual([])
    expect(r.bewertungen).toBeUndefined()
  })
})

describe('kategorieUmwandeln', () => {
  it('macht aus Ausgaben der Kategorie Umbuchungen auf das Konto', () => {
    const b: Buchung = {
      kennung: 'B1', titel: 'Sparen', betrag: 10000, datum: 0, typ: 'Ausgabe', kategorie: 'Sparen',
      notiz: '', wiederkehrend: false, dauerauftragID: null,
    }
    const r = kategorieUmwandeln({ buchungen: [b], auftraege: [] }, 'Sparen', 'TG')
    expect(r.sichern?.buchungen?.[0]).toMatchObject({ kennung: 'B1', gegenkonto: 'TG' })
    expect(r.sichern?.auftraege).toEqual([])
  })
})
