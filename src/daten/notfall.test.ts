import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Buchung, Kategorie } from './modelle'
import { bestandErsetzen, bestandLaden, schliessen, wertLoeschen, type Bestand } from './speicher'
import {
  NOTFALL_SCHLUESSEL, notfallAenderungen, notfallLesen, notfallSichern, notfallStandLesen, notfallWiederherstellen,
} from './notfall'

const b = (kennung: string, betrag = 100, titel = kennung): Buchung => ({
  kennung, titel, betrag, datum: Date.UTC(2026, 0, 5), typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '',
  wiederkehrend: false, dauerauftragID: null,
})
const kat: Kategorie = { id: 'K1', name: 'Sonstiges', typ: 'Ausgabe', symbol: 'circle-ellipsis', farbe: '#8E8E93' }
const bestand = (buchungen: Buchung[]): Bestand => ({ buchungen, auftraege: [], vorlagen: [], kategorien: [kat] })

afterEach(async () => {
  await bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [] })
  await wertLoeschen(NOTFALL_SCHLUESSEL)
  await schliessen()
})

describe('Notfall-Sicherung', () => {
  it('ohne Sicherung: nichts da, Wiederherstellen ändert nichts', async () => {
    expect(await notfallLesen()).toBeNull()
    expect(await notfallStandLesen()).toBeNull()
    await bestandErsetzen(bestand([b('A')]))
    const e = await notfallWiederherstellen()
    expect(e.anzahl).toBe(0)
    expect((await bestandLaden()).buchungen).toHaveLength(1)
  })

  it('sichern und lesen (bleibt nach erneutem Öffnen erhalten), meldet den Stand', async () => {
    let gemeldet: unknown = null
    const hoeren = (e: Event) => { gemeldet = (e as CustomEvent).detail }
    notfallAenderungen.addEventListener('gesichert', hoeren)
    const s = await notfallSichern(bestand([b('A'), b('B')]), 1_000)
    notfallAenderungen.removeEventListener('gesichert', hoeren)
    expect(s).toEqual({ datum: 1_000, buchungen: 2 })
    expect(gemeldet).toEqual(s)
    await schliessen()
    expect(await notfallStandLesen()).toEqual({ datum: 1_000, buchungen: 2 })
    expect((await notfallLesen())?.bestand.buchungen.map((x) => x.kennung)).toEqual(['A', 'B'])
  })

  it('holt Fehlendes zurück, löscht nichts und verdoppelt nichts', async () => {
    await notfallSichern(bestand([b('A'), b('B'), b('C')]))
    // Seitdem: C verloren, D neu hinzugekommen
    await bestandErsetzen(bestand([b('A'), b('B'), b('D')]))
    const e = await notfallWiederherstellen()
    expect(e.anzahl).toBe(1)
    expect(e.meldung).toBe('1 Einträge aus der Notfall-Sicherung zurückgeholt.')
    const d = await bestandLaden()
    expect(d.buchungen.map((x) => x.kennung).sort()).toEqual(['A', 'B', 'C', 'D'])
    expect(d.kategorien).toHaveLength(1)

    // Zweites Mal: nichts mehr zu tun
    const nochmal = await notfallWiederherstellen()
    expect(nochmal.anzahl).toBe(0)
    expect(nochmal.meldung).toBe('Die Notfall-Sicherung enthält nichts, was fehlt.')
    expect((await bestandLaden()).buchungen).toHaveLength(4)
  })

  it('gleicher Inhalt mit anderer Kennung wird nicht verdoppelt', async () => {
    await notfallSichern(bestand([b('X1', 500, 'Miete')]))
    await bestandErsetzen(bestand([b('Y1', 500, 'Miete')]))
    await notfallWiederherstellen()
    expect((await bestandLaden()).buchungen).toHaveLength(1)
  })

  it('nimmt eine eigene Schreibfunktion (useDaten().bestandErsetzen)', async () => {
    await notfallSichern(bestand([b('A')]))
    await bestandErsetzen(bestand([]))
    let geschrieben: Bestand | null = null
    const e = await notfallWiederherstellen(async (x) => { geschrieben = x; await bestandErsetzen(x) })
    expect(e.anzahl).toBe(1)
    expect(geschrieben!.buchungen.map((x) => x.kennung)).toEqual(['A'])
  })
})
