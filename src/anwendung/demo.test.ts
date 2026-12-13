import { describe, expect, it } from 'vitest'
import { UMBUCHUNG } from '../daten/modelle'
import { aenderungAnwenden } from '../logik/aenderung'
import { kontostand } from '../logik/konten'
import { faelligEintragen } from './dauerauftraege'
import { demoBestand } from './demo'

const JETZT = new Date(2026, 11, 13, 15).getTime()

describe('Demo-Daten', () => {
  const roh = demoBestand(JETZT)
  const b = aenderungAnwenden(roh, faelligEintragen(roh.auftraege, roh.bewertungen, JETZT))

  it('sind immer gleich und erfunden (keine Kontonummern)', () => {
    const ohneIds = (x: typeof roh) => JSON.stringify({ ...x, kategorien: x.kategorien.map((k) => ({ ...k, id: '' })) })
    expect(ohneIds(demoBestand(JETZT))).toBe(ohneIds(roh))   // Kategorie-IDs sind zufällig, alles andere gleich
    expect(JSON.stringify(b)).not.toMatch(/[A-Z]{2}\d{2}\s?\d{4}\s?\d{4}/)
    expect(b.konten.every((k) => k.erkennung.length === 0)).toBe(true)
  })

  it('der Planer trägt gut ein Jahr Daueraufträge ein', () => {
    const gehalt = b.buchungen.filter((x) => x.dauerauftragID === 'DEMO-A-GEHALT')
    expect(gehalt).toHaveLength(14)   // 13 Monate zurück bis heute
    expect(b.buchungen.length).toBeGreaterThan(150)
    expect(b.buchungen.every((x) => x.datum <= JETZT)).toBe(true)
    expect(new Set(b.buchungen.map((x) => x.kennung)).size).toBe(b.buchungen.length)
  })

  it('alle Kategorien gibt es, Konten haben sinnvolle Stände', () => {
    const namen = new Set(b.kategorien.map((k) => `${k.typ}|${k.name}`))
    for (const x of [...b.buchungen, ...b.auftraege]) {
      if (x.kategorie !== UMBUCHUNG) expect(namen.has(`${x.typ}|${x.kategorie}`), x.kategorie).toBe(true)
    }
    for (const k of b.konten.filter((k) => k.art !== 'depot')) expect(kontostand(k, b.buchungen, JETZT)!).toBeGreaterThan(0)
    expect(b.bewertungen.length).toBeGreaterThanOrEqual(12)
  })
})
