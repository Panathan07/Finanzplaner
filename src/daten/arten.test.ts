/**
 * Vollständigkeitstest: Jede Datenart aus dem Register übersteht den ganzen Weg –
 * Speichern → Laden → Abgleich → Sicherungsdatei → Wiederherstellen.
 * Wer eine neue Art einführt und eine Stelle vergisst, sieht es hier (oder schon als Typfehler).
 */
import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { leererStand, zusammenfuehren } from '../sync/abgleich'
import { aenderungAnwenden } from '../logik/aenderung'
import { ALLE_ARTEN, bestandAuffuellen, EINTRAG_ARTEN, kennungVon, leererBestand } from './arten'
import { alsBestand, alsSyncDaten } from './bestand'
import { beispiel, beispielBestand } from './beispiele.test-hilfe'
import { dateiInhalt, dateiLesen, pruefsumme, sicherungLaden, sichern, wiederherstellen } from './sicherung'
import { anwenden, bestandErsetzen, bestandLaden, schliessen } from './speicher'

afterEach(async () => {
  await bestandErsetzen(leererBestand())
  await schliessen()
})

describe('Register der Datenarten', () => {
  it('jede Art hat eine Kennung', () => {
    const e = beispiel()
    for (const art of ALLE_ARTEN) expect(kennungVon(art, e[art])).toMatch(/-1/)
  })

  it('Speichern und Laden – nach erneutem Öffnen', async () => {
    await bestandErsetzen(beispielBestand())
    await schliessen()
    expect(await bestandLaden()).toEqual(beispielBestand())
  })

  it('Änderungssatz je Art: sichern und löschen landen im Speicher wie im Zustand', async () => {
    await bestandErsetzen(beispielBestand(1))
    const zwei = beispiel(2)
    const a = {
      sichern: Object.fromEntries(EINTRAG_ARTEN.map((art) => [art, [zwei[art]]])),
      loeschen: Object.fromEntries(EINTRAG_ARTEN.map((art) => [art, [kennungVon(art, beispiel(1)[art])]])),
    }
    await anwenden(a)
    const geladen = await bestandLaden()
    expect(geladen).toEqual(aenderungAnwenden(beispielBestand(1), a))
    for (const art of EINTRAG_ARTEN) expect(geladen[art]).toEqual([zwei[art]])
  })

  it('Abgleich: nichts geht verloren, nichts verdoppelt sich', () => {
    const b = beispielBestand()
    const zusammen = alsBestand(zusammenfuehren(null, alsSyncDaten(b), leererStand(), false))
    expect(zusammen).toEqual(b)
    // Datei vom anderen Gerät mit anderen Einträgen jeder Art
    const beide = alsBestand(zusammenfuehren(null, alsSyncDaten(b), alsSyncDaten(beispielBestand(2)), false))
    for (const art of ALLE_ARTEN) expect(beide[art]).toHaveLength(2)
  })

  it('Sicherungsdatei: hin und zurück', () => {
    const b = beispielBestand()
    expect(dateiLesen(dateiInhalt(b)).bestand).toEqual(b)
  })

  it('Prüfsumme ändert sich bei jeder Art', () => {
    const basis = pruefsumme(beispielBestand())
    for (const art of ALLE_ARTEN) {
      const geaendert = { ...beispielBestand(), [art]: [beispiel(2)[art]] }
      expect(pruefsumme(geaendert), art).not.toBe(basis)
    }
  })

  it('lokale Sicherung und Wiederherstellen umfassen alle Arten', async () => {
    const info = await sichern('manuell', { bestand: beispielBestand() })
    expect(await sicherungLaden(info!.id)).toEqual(beispielBestand())
    await wiederherstellen(beispielBestand(), 'ersetzen')
    expect(await bestandLaden()).toEqual(beispielBestand())
  })

  it('auffüllen: ältere Sicherung ohne neuere Arten', () => {
    expect(bestandAuffuellen({ buchungen: [beispiel().buchungen] })).toEqual({ ...leererBestand(), buchungen: [beispiel().buchungen] })
    expect(bestandAuffuellen({ konten: 'kaputt' } as never)).toEqual(leererBestand())
  })
})
