import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { symboleLaden } from './symbolLader'
import {
  alleSymbole, anzahlDeutsch, anzahlGesamt, katalogZeilen, normalisiert, symbolEintraege, symbolExistiert, symbolSuchen,
} from './symbolKatalog'

beforeAll(async () => { await symboleLaden() }, 60_000)

const ICONS = fileURLToPath(new URL('../../node_modules/lucide-react/dist/esm/icons/', import.meta.url))
const dateien = new Set(readdirSync(ICONS).filter((f) => f.endsWith('.mjs') && f !== 'index.mjs').map((f) => f.slice(0, -4)))

/** Alias-Dateien (z. B. „home“) leiten nur auf ein anderes Icon weiter */
function istAlias(name: string): boolean {
  return readFileSync(ICONS + name + '.mjs', 'utf8').startsWith('export { default } from')
}

describe('Symbol-Katalog', () => {
  it('jedes Lucide-Symbol im Katalog gibt es in node_modules', () => {
    const fehlend = katalogZeilen().map((z) => z.name).filter((n) => !dateien.has(n))
    expect(fehlend).toEqual([])
  })

  it('benutzt nur die eigentlichen Namen, keine Aliase (sonst doppelte Symbole)', () => {
    const aliase = katalogZeilen().map((z) => z.name).filter(istAlias)
    expect(aliase).toEqual([])
  })

  it('hat keine doppelten Einträge und jeder hat eine Gruppe', () => {
    const namen = alleSymbole()
    expect(new Set(namen).size).toBe(namen.length)
    for (const z of katalogZeilen()) expect(z.gruppe).not.toBe('')
  })

  it('zählt deutsche und alle Symbole', () => {
    expect(anzahlDeutsch()).toBe(katalogZeilen().length)
    expect(anzahlDeutsch()).toBeGreaterThan(500)
    // alle Lucide-Icons ohne Aliase
    const ohneAlias = [...dateien].filter((n) => !istAlias(n))
    expect(anzahlGesamt()).toBe(ohneAlias.length)
    expect(symbolEintraege().slice(0, anzahlDeutsch()).every((e) => e.deutsch)).toBe(true)
  })

  it('normalisiert Umlaute wie Swift', () => {
    expect(normalisiert('Gemüse')).toBe('gemuse')
    expect(normalisiert('gemuese')).toBe('gemuse')
    expect(normalisiert('Straße')).toBe('strasse')
    expect(normalisiert(' Café ')).toBe('cafe')
  })

  it('findet „Essen“', () => {
    const t = symbolSuchen('Essen')
    expect(t[0]).toBe('utensils')
    expect(t).toContain('utensils-crossed')
  })

  it('findet „Auto“', () => {
    expect(symbolSuchen('Auto')[0]).toBe('car')
    expect(symbolSuchen('auto')).toContain('car-battery')
  })

  it('findet „Sport“ und „Haus“', () => {
    expect(symbolSuchen('Sport')).toContain('person-running')
    expect(symbolSuchen('Haus')[0]).toBe('house')
  })

  it('findet mit und ohne Umlaute gleich', () => {
    expect(symbolSuchen('Gemüse')[0]).toBe('carrot')
    expect(symbolSuchen('gemuese')[0]).toBe('carrot')
    expect(symbolSuchen('Fußball')[0]).toBe('football')
    expect(symbolSuchen('fussball')[0]).toBe('football')
    expect(symbolSuchen('Türschloss')).toContain('door-closed-locked')
  })

  it('Präfix, Teilwort und längere Wörter', () => {
    expect(symbolSuchen('tank')[0]).toBe('fuel')                      // „tanken“
    expect(symbolSuchen('markt')).toContain('shopping-cart')         // „supermarkt“
    expect(symbolSuchen('restaurantbesuch')).toContain('utensils')   // enthält „restaurant“
  })

  it('mehrere Wörter: erst alle, sonst eins', () => {
    expect(symbolSuchen('kaffee frühstück')[0]).toBe('coffee')
    expect(symbolSuchen('kaffee xyzqq')).toContain('coffee')
  })

  it('englische Wörter aus den Namen der übrigen Icons', () => {
    expect(symbolSuchen('rocket')).toContain('rocket')
  })

  it('leerer Text liefert alle, Unsinn nichts', () => {
    expect(symbolSuchen('  ')).toHaveLength(anzahlGesamt())
    expect(symbolSuchen('qqxxzz')).toEqual([])
  })

  it('erkennt vorhandene Lucide-Namen (auch Aliase)', () => {
    expect(symbolExistiert('house')).toBe(true)
    expect(symbolExistiert('home')).toBe(true)
    expect(symbolExistiert('gibtsnicht')).toBe(false)
    expect(symbolExistiert('')).toBe(false)
  })
})
