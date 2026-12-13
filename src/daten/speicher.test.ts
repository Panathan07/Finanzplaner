import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Buchung } from './modelle'
import { alsBestand, alsSyncDaten } from './bestand'
import { bestandErsetzen, bestandLaden, loeschen, schliessen, sichern, wert, wertSetzen } from './speicher'

const b = (kennung: string, betrag = 100): Buchung => ({
  kennung, titel: kennung, betrag, datum: 0, typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '',
  wiederkehrend: false, dauerauftragID: null,
})

afterEach(async () => {
  await bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [] })
  await schliessen()
})

describe('Speicher (IndexedDB)', () => {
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
    const neu = { buchungen: [b('N1'), b('N2')], auftraege: [], vorlagen: [], kategorien: [], konten: [] }
    await bestandErsetzen(alsBestand(alsSyncDaten(neu)))
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['N1', 'N2'])
  })

  it('Werte', async () => {
    await wertSetzen('sync.basis', { a: 1 })
    expect(await wert('sync.basis')).toEqual({ a: 1 })
    expect(await wert('gibtsnicht')).toBeUndefined()
  })
})
