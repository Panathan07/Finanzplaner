import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { leererBestand } from './arten'
import { beispiel, beispielBestand } from './beispiele.test-hilfe'
import { aenderungen, fehler } from './ereignisse'
import type { Buchung } from './modelle'
import * as speicher from './speicher'
import * as store from './store'

afterEach(async () => {
  await speicher.bestandErsetzen(leererBestand())
  store.starten(leererBestand())
  await speicher.schliessen()
  vi.restoreAllMocks()
})

describe('Store', () => {
  it('Änderung: erst gesichert, dann angezeigt und gemeldet; andere Arten bleiben dieselben Objekte', async () => {
    store.starten(beispielBestand())
    await speicher.bestandErsetzen(beispielBestand())
    const vorher = store.aktuell()
    const gemeldet = vi.fn(), zuhoerer = vi.fn()
    aenderungen.addEventListener('geaendert', gemeldet)
    const weg = store.abonnieren(zuhoerer)

    const neu = beispiel(2).buchungen
    expect(await store.ausfuehren({ sichern: { buchungen: [neu] } })).toBe(true)
    expect(store.aktuell().buchungen).toHaveLength(2)
    expect(store.aktuell().konten).toBe(vorher.konten)
    expect((await speicher.bestandLaden()).buchungen).toHaveLength(2)
    expect(gemeldet).toHaveBeenCalledTimes(1)
    expect(zuhoerer).toHaveBeenCalledTimes(1)
    weg()
    aenderungen.removeEventListener('geaendert', gemeldet)
  })

  it('Sichern schlägt fehl: Anzeige bleibt, Meldung erscheint', async () => {
    store.starten(beispielBestand())
    const vorher = store.aktuell()
    const meldung = vi.fn()
    fehler.addEventListener('fehler', meldung)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const kaputt = { ...beispiel(2).buchungen, kennung: undefined } as unknown as Buchung
    expect(await store.ausfuehren({ sichern: { buchungen: [kaputt] } })).toBe(false)
    expect(store.aktuell()).toBe(vorher)
    expect(meldung).toHaveBeenCalledTimes(1)
    fehler.removeEventListener('fehler', meldung)
  })

  it('Neuladen übernimmt, was andere (Sync, Planer) in den Speicher geschrieben haben – ohne Meldung', async () => {
    store.starten(leererBestand())
    await speicher.bestandErsetzen(beispielBestand())
    const gemeldet = vi.fn()
    aenderungen.addEventListener('geaendert', gemeldet)
    await store.neuLaden()
    expect(store.aktuell()).toEqual(beispielBestand())
    expect(gemeldet).not.toHaveBeenCalled()
    aenderungen.removeEventListener('geaendert', gemeldet)
  })

  it('leere Änderung tut nichts', async () => {
    const vorher = store.aktuell()
    expect(await store.ausfuehren({})).toBe(true)
    expect(store.aktuell()).toBe(vorher)
  })
})
