import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Buchung } from './modelle'
import { alsBestand, alsSyncDaten } from './bestand'
import { anwenden, bestandErsetzen, bestandLaden, loeschen, schliessen, sichern, wert, wertSetzen } from './speicher'

const b = (kennung: string, betrag = 100): Buchung => ({
  kennung, titel: kennung, betrag, datum: 0, typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '',
  wiederkehrend: false, dauerauftragID: null,
})

afterEach(async () => {
  await bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] })
  await schliessen()
})

describe('Speicher (IndexedDB)', () => {
  it('Änderungssatz: alles in einer Transaktion', async () => {
    await sichern('buchungen', [b('A'), b('B')])
    await anwenden({ sichern: { buchungen: [b('C')] }, loeschen: { buchungen: ['A'] }, konten: [], wertpapiere: [], bewertungen: [] })
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['B', 'C'])
    // Ein ungültiger Eintrag (ohne Kennung) → nichts davon wird geschrieben, auch nicht das Löschen
    const kaputt = { ...b('D'), kennung: undefined } as unknown as Buchung
    await expect(anwenden({ sichern: { buchungen: [b('E'), kaputt] }, loeschen: { buchungen: ['B'] } })).rejects.toBeDefined()
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['B', 'C'])
  })

  it('sichern, ersetzen, löschen', async () => {
    await sichern('buchungen', [b('A'), b('B')])
    await sichern('buchungen', [b('A', 999)])
    let d = await bestandLaden()
    expect(d.buchungen.map((x) => [x.kennung, x.betrag])).toEqual([['A', 999], ['B', 100]])
    await loeschen('buchungen', ['A'])
    d = await bestandLaden()
    expect(d.buchungen.map((x) => x.kennung)).toEqual(['B'])
  })

  it('bleibt nach erneutem Öffnen erhalten', async () => {
    await sichern('buchungen', [b('X')])
    await wertSetzen('kategorien', [{ id: 'K', name: 'Miete', typ: 'Ausgabe', symbol: 'house', farbe: '#000000' }])
    await schliessen()
    const d = await bestandLaden()
    expect(d.buchungen).toHaveLength(1)
    expect(d.kategorien[0].name).toBe('Miete')
  })

  it('Bestand ersetzen und Rundreise über SyncDaten', async () => {
    await sichern('buchungen', [b('ALT')])
    const neu = { buchungen: [b('N1'), b('N2')], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] }
    await bestandErsetzen(alsBestand(alsSyncDaten(neu)))
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['N1', 'N2'])
  })

  it('speichert Wertpapiere und Bewertungen mit dem Bestand', async () => {
    const wp = { kennung: 'W', depot: 'D', name: 'World', isin: 'IE00B4L5Y983', wkn: null, art: 'etf' as const, waehrung: 'EUR', farbe: '#AF52DE', archiviert: false, erstelltAm: 0 }
    const bw = { kennung: 'W|1', wertpapier: 'W', datum: 1, wert: 123456, stueck: 2_500_000, kurs: null, quelle: 'hand' as const }
    await bestandErsetzen(alsBestand(alsSyncDaten({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [wp], bewertungen: [bw] })))
    const d = await bestandLaden()
    expect(d.wertpapiere).toEqual([wp])
    expect(d.bewertungen).toEqual([bw])
  })

    it('Werte', async () => {
    await wertSetzen('sync.basis', { a: 1 })
    expect(await wert('sync.basis')).toEqual({ a: 1 })
    expect(await wert('gibtsnicht')).toBeUndefined()
  })
})
