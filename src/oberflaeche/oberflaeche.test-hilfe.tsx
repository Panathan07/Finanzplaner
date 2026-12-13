/**
 * Testhilfe für Oberflächen-Tests (jsdom + fake-indexeddb): Ansicht mit erfundenem Bestand rendern.
 * Nur von *.test.tsx benutzt.
 */
import 'fake-indexeddb/auto'
import { cleanup, render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, beforeAll, vi } from 'vitest'
import { leererBestand } from '../daten/arten'
import { DatenAnbieter } from '../daten/DatenKontext'
import type { Bestand, Kategorie } from '../daten/modelle'
import * as speicher from '../daten/speicher'
import * as store from '../daten/store'

/** Was jsdom nicht kann, aber die Oberfläche benutzt */
beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia
  Element.prototype.scrollTo ??= function () {}
  Element.prototype.scrollIntoView ??= function () {}
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  globalThis.IntersectionObserver ??= class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } } as unknown as typeof IntersectionObserver
  // jsdoms Blob kann kein stream() (Browser schon) – die Verschlüsselung packt damit
  if (!('stream' in Blob.prototype)) {
    Object.defineProperty(Blob.prototype, 'stream', {
      value(this: Blob) {
        return new ReadableStream<Uint8Array>({
          start: async (c) => { c.enqueue(new Uint8Array(await this.arrayBuffer())); c.close() },
        })
      },
    })
  }
  // Symbole werden aus einer Datei nachgeladen – im Test nicht nötig
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })))
})

afterEach(async () => {
  cleanup()
  await speicher.bestandErsetzen(leererBestand())
  store.starten(leererBestand())
  await speicher.schliessen()
})

export const KATEGORIEN: Kategorie[] = [
  { id: 'K1', name: 'Lebensmittel', typ: 'Ausgabe', symbol: 'shopping-cart', farbe: '#34C759' },
  { id: 'K2', name: 'Miete', typ: 'Ausgabe', symbol: 'house', farbe: '#007AFF' },
  { id: 'K3', name: 'Sonstiges', typ: 'Ausgabe', symbol: 'tag', farbe: '#8E8E93' },
  { id: 'K4', name: 'Gehalt', typ: 'Einnahme', symbol: 'briefcase', farbe: '#34C759' },
  { id: 'K5', name: 'Zinsen & Dividenden', typ: 'Einnahme', symbol: 'percent', farbe: '#FF9500' },
  { id: 'K6', name: 'Sonstiges', typ: 'Einnahme', symbol: 'tag', farbe: '#8E8E93' },
]

/** Bestand speichern und Ansicht darin rendern; liefert userEvent und den Bestand aus dem Speicher */
export async function zeigen(inhalt: ReactNode, teil: Partial<Bestand> = {}) {
  const b: Bestand = { ...leererBestand(), kategorien: KATEGORIEN, ...teil }
  await speicher.bestandErsetzen(b)
  const nutzer = userEvent.setup()
  const ergebnis = render(<DatenAnbieter start={b}>{inhalt}</DatenAnbieter>)
  return { nutzer, ...ergebnis, gespeichert: () => speicher.bestandLaden() }
}
