import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Dauerauftrag } from './modelle'
import { altdateiUebernehmen, planerAusfuehren } from './aktionen'
import { protokollLaden, protokollLeeren } from './protokoll'
import { standardKategorien } from '../logik/kategorien'
import { bestandErsetzen, bestandLaden, kategorienSichern, schliessen, sichern } from './speicher'

afterEach(async () => {
  await bestandErsetzen({ buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] })
  await schliessen()
})

const miete: Dauerauftrag = {
  kennung: 'M', titel: 'Miete', betrag: 41500, typ: 'Ausgabe', kategorie: 'Miete', notiz: '',
  start: new Date(2026, 9, 1).getTime(), intervall: 1, einheit: 'monate', endeArt: 'nie', ende: 0, anzahl: 12,
  pausiert: false, gebuchtBis: null, erstelltAm: 0,
}

describe('Abläufe', () => {
  it('Planer trägt fällige Termine einmal ein', async () => {
    await sichern('auftraege', [miete])
    expect(await planerAusfuehren(new Date(2026, 11, 11).getTime())).toBe(3)
    expect(await planerAusfuehren(new Date(2026, 11, 11).getTime())).toBe(0)
    const d = await bestandLaden()
    expect(d.buchungen).toHaveLength(3)
    expect(new Date(d.auftraege[0].gebuchtBis!).getMonth()).toBe(11)
  })

  it('Planer beim Start (Store noch leer) protokolliert nur, was er eingetragen hat', async () => {
    await protokollLeeren()
    await kategorienSichern(standardKategorien())   // gäbe vorher fälschlich „… Kategorien neu“
    await sichern('auftraege', [miete])
    expect(await planerAusfuehren(new Date(2026, 11, 11).getTime())).toBe(3)
    const [eintrag, ...rest] = await protokollLaden()
    expect(rest).toEqual([])
    expect(eintrag.quelle).toBe('Planer')
    expect(eintrag.arten).toEqual({
      buchungen: { neu: 3, geaendert: 0, geloescht: 0 },
      auftraege: { neu: 0, geaendert: 1, geloescht: 0 },
    })
  })

  it('alte Datei übernehmen – zweimal ergibt keine Duplikate', async () => {
    const datei = JSON.stringify({
      format: 'Finanzen-Sync', version: 1, geschriebenAm: 0,
      daten: {
        buchungen: { 'A-1': { titel: 'Rewe', betrag: '12.5', datum: 818511840, typ: 'Ausgabe', kategorie: 'Lebensmittel', notiz: '', wiederkehrend: false } },
        auftraege: {},
        kategorien: [{ id: 'K-1', name: 'Lebensmittel', typRaw: 'Ausgabe', symbol: 'cart', rot: 0.2, gruen: 0.78, blau: 0.35 }],
      },
    })
    expect(await altdateiUebernehmen(datei)).toEqual({ buchungen: 1, auftraege: 0, kategorien: 1 })
    await altdateiUebernehmen(datei)
    const d = await bestandLaden()
    expect(d.buchungen).toHaveLength(1)
    expect(d.buchungen[0].betrag).toBe(1250)
    expect(d.kategorien.map((k) => k.symbol)).toEqual(['shopping-cart'])
  })
})
