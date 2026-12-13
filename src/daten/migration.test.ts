/** Umstellung des Speichers von Version 1 (Listen unter `werte`) auf Version 2 (eigene Stores) */
import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { afterEach, describe, expect, it } from 'vitest'
import { beispielBestand } from './beispiele.test-hilfe'
import { sicherungenLesen, sicherungLaden } from './sicherung'
import { bestandLaden, schliessen, UMSTELLUNG_SICHERUNG, VERSION, wert } from './speicher'

/** Datenbank so anlegen, wie die App bis Version 1 sie geschrieben hat */
async function version1Anlegen(b: ReturnType<typeof beispielBestand> | null) {
  const d = await openDB('finanzplaner', 1, {
    upgrade(x) {
      x.createObjectStore('buchungen', { keyPath: 'kennung' }).createIndex('datum', 'datum')
      x.createObjectStore('auftraege', { keyPath: 'kennung' })
      x.createObjectStore('vorlagen', { keyPath: 'kennung' })
      x.createObjectStore('werte')
    },
  })
  if (b) {
    for (const e of b.buchungen) await d.put('buchungen', e)
    for (const e of b.auftraege) await d.put('auftraege', e)
    for (const e of b.vorlagen) await d.put('vorlagen', e)
    await d.put('werte', b.kategorien, 'kategorien')
    await d.put('werte', b.konten, 'konten')
    await d.put('werte', b.wertpapiere, 'wertpapiere')
    await d.put('werte', b.bewertungen, 'bewertungen')
  }
  await d.put('werte', 'xyz', 'sync.basis')   // andere Werte bleiben unberührt
  d.close()
}

afterEach(async () => {
  await schliessen()
  await new Promise((ok) => { const r = indexedDB.deleteDatabase('finanzplaner'); r.onsuccess = r.onerror = ok })
})

describe('Speicher-Umstellung 1 → 2', () => {
  it('übernimmt alle Daten, räumt `werte` auf und legt vorher eine Sicherung an', async () => {
    await version1Anlegen(beispielBestand())
    expect(await bestandLaden()).toEqual(beispielBestand())
    expect(await wert('konten')).toBeUndefined()
    expect(await wert('wertpapiere')).toBeUndefined()
    expect(await wert('bewertungen')).toBeUndefined()
    expect(await wert('sync.basis')).toBe('xyz')

    // Die Kopie erscheint als Sicherung „Vor Speicher-Umstellung“
    const liste = await sicherungenLesen()
    expect(liste.map((s) => s.grund)).toEqual(['umstellung'])
    expect(await sicherungLaden(liste[0].id)).toEqual(beispielBestand())
    expect(await wert(UMSTELLUNG_SICHERUNG)).toBeUndefined()

    // Erneutes Öffnen: Version 2, nichts doppelt
    await schliessen()
    const d = await openDB('finanzplaner')
    expect(d.version).toBe(VERSION)
    d.close()
    expect(await bestandLaden()).toEqual(beispielBestand())
    expect(await sicherungenLesen()).toHaveLength(1)
  })

  it('leere Datenbank: keine Sicherung', async () => {
    await version1Anlegen(null)
    expect((await bestandLaden()).buchungen).toEqual([])
    expect(await sicherungenLesen()).toEqual([])
  })

  it('ganz neues Gerät: legt gleich Version 2 an', async () => {
    expect((await bestandLaden()).konten).toEqual([])
    const d = await openDB('finanzplaner')
    expect([...d.objectStoreNames].sort()).toEqual(['auftraege', 'bewertungen', 'buchungen', 'konten', 'vorlagen', 'werte', 'wertpapiere'])
    d.close()
  })
})
