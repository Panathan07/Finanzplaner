import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Buchung, Kategorie } from './modelle'
import { bestandErsetzen, bestandLaden, schliessen, wert, wertLoeschen, wertSetzen, type Bestand } from './speicher'
import {
  ausduennen, automatischSichern, dateiInhalt, dateiLesen, pruefsumme, sichern, sicherungenLesen, sicherungLaden,
  wiederherstellen, type SicherungInfo,
} from './sicherung'

const b = (kennung: string, betrag = 100): Buchung => ({
  kennung, titel: kennung, betrag, datum: Date.UTC(2026, 0, 5), typ: 'Ausgabe', kategorie: 'Sonstiges', notiz: '',
  wiederkehrend: false, dauerauftragID: null,
})
const kat: Kategorie = { id: 'K1', name: 'Sonstiges', typ: 'Ausgabe', symbol: 'circle-ellipsis', farbe: '#8E8E93' }
const bestand = (buchungen: Buchung[]): Bestand => ({ buchungen, auftraege: [], vorlagen: [], kategorien: [kat], konten: [], wertpapiere: [], bewertungen: [] })
const TAG = 86_400_000
const T0 = new Date(2026, 5, 10, 12).getTime()

afterEach(async () => {
  for (const s of await sicherungenLesen()) await wertLoeschen(`sicherung.daten.${s.id}`)
  await wertLoeschen('sicherung.index')
  await bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] })
  await schliessen()
})

describe('Lokale Sicherung', () => {
  it('Prüfsumme hängt nicht von der Reihenfolge ab', () => {
    expect(pruefsumme(bestand([b('A'), b('B')]))).toBe(pruefsumme(bestand([b('B'), b('A')])))
    expect(pruefsumme(bestand([b('A')]))).not.toBe(pruefsumme(bestand([b('A', 101)])))
  })

  it('sichert, liest zurück und legt bei gleichem Inhalt keine zweite an', async () => {
    await bestandErsetzen(bestand([b('A'), b('B')]))
    const s = await sichern('manuell', { jetzt: T0 })
    expect(s).toMatchObject({ grund: 'manuell', buchungen: 2, kategorien: 1 })
    expect(await sichern('abgleich', { jetzt: T0 + 1000 })).toBeNull()
    expect(await sichern('manuell', { jetzt: T0 + 2000, erzwingen: true })).not.toBeNull()
    await schliessen()
    const liste = await sicherungenLesen()
    expect(liste).toHaveLength(2)
    expect(liste[0].datum).toBe(T0 + 2000)
    expect((await sicherungLaden(liste[1].id))?.buchungen.map((x) => x.kennung)).toEqual(['A', 'B'])
  })

  it('automatisch höchstens einmal am Tag und nur bei Änderungen', async () => {
    await bestandErsetzen(bestand([b('A')]))
    expect(await automatischSichern(T0)).not.toBeNull()
    await bestandErsetzen(bestand([b('A'), b('B')]))
    expect(await automatischSichern(T0 + 3_600_000)).toBeNull()        // gleicher Tag
    expect(await automatischSichern(T0 + TAG)).not.toBeNull()           // nächster Tag, geändert
    expect(await automatischSichern(T0 + 2 * TAG)).toBeNull()           // nichts geändert
    expect(await sicherungenLesen()).toHaveLength(2)
  })

  it('dünnt aus: die letzten 10, dann pro Tag, Woche, Monat', () => {
    const liste: SicherungInfo[] = []
    for (let i = 0; i < 400; i++) {
      for (const h of [0, 6]) {
        liste.push({ id: `${i}-${h}`, datum: T0 - i * TAG - h * 3_600_000, grund: 'automatisch', buchungen: 0, auftraege: 0, kategorien: 0, pruefsumme: '' })
      }
    }
    const bleiben = ausduennen(liste, T0)
    expect(bleiben.slice(0, 10).map((s) => s.id)).toEqual(liste.slice(0, 10).map((s) => s.id))
    expect(bleiben.length).toBeGreaterThan(20)
    expect(bleiben.length).toBeLessThan(40)
    expect(bleiben.every((s) => T0 - s.datum <= 366 * TAG)).toBe(true)
  })

  it('wiederherstellen: zusammenführen holt Fehlendes zurück, ersetzen nimmt den alten Stand', async () => {
    await bestandErsetzen(bestand([b('A'), b('B')]))
    const s = (await sichern('manuell', { jetzt: T0 }))!
    await bestandErsetzen(bestand([b('B'), b('C')]))
    const quelle = (await sicherungLaden(s.id))!

    const z = await wiederherstellen(quelle, 'zusammenfuehren')
    expect(z.anzahl).toBe(1)
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['A', 'B', 'C'])

    const e = await wiederherstellen(quelle, 'ersetzen')
    expect(e.anzahl).toBe(1)
    expect((await bestandLaden()).buchungen.map((x) => x.kennung).sort()).toEqual(['A', 'B'])
    // Vorher-Stand wurde gesichert
    const liste = await sicherungenLesen()
    expect(liste[0].grund).toBe('wiederherstellen')
    expect(liste[0].buchungen).toBe(3)
  })

  it('übernimmt die alte Notfall-Sicherung', async () => {
    await wertSetzen('notfall.sicherung', { datum: T0, bestand: bestand([b('X')]) })
    const liste = await sicherungenLesen()
    expect(liste).toHaveLength(1)
    expect(liste[0]).toMatchObject({ grund: 'notfall', datum: T0, buchungen: 1 })
    expect(await wert('notfall.sicherung')).toBeUndefined()
  })

  it('Depot: in Datei und Prüfsumme, ältere Sicherungen bleiben vergleichbar', () => {
    const ohne = bestand([b('A')])
    const wp = { kennung: 'W', depot: 'D', name: 'World', isin: null, wkn: null, art: 'etf' as const, waehrung: 'EUR', farbe: '#AF52DE', archiviert: false, erstelltAm: 0 }
    const mit: Bestand = { ...ohne, wertpapiere: [wp], bewertungen: [] }
    expect(pruefsumme({ ...ohne, wertpapiere: [], bewertungen: [] })).toBe(pruefsumme(ohne))
    expect(pruefsumme(mit)).not.toBe(pruefsumme(ohne))
    expect(dateiLesen(dateiInhalt(mit)).bestand.wertpapiere).toEqual([wp])
    expect(dateiLesen(dateiInhalt(ohne)).bestand.bewertungen).toEqual([])
  })

  it('Datei hin und zurück, Fehler bei fremden Dateien', () => {
    const d = dateiLesen(dateiInhalt(bestand([b('A')]), T0))
    expect(d.datum).toBe(T0)
    expect(d.bestand.buchungen).toHaveLength(1)
    expect(() => dateiLesen('kein json')).toThrow()
    expect(() => dateiLesen('{"a":1}')).toThrow()
  })
})
