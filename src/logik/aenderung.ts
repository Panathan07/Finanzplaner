/** Änderungssätze (siehe `Aenderung` in modelle.ts): anwenden, verbinden, zählen – rein, ohne Speicher */
import type { Aenderung, Bestand } from '../daten/modelle'

const EINZELN = ['buchungen', 'auftraege', 'vorlagen'] as const
const LISTEN = ['kategorien', 'konten', 'wertpapiere', 'bewertungen'] as const

function ersetzen<T extends { kennung: string }>(alt: readonly T[], neu: readonly T[], weg: readonly string[]): T[] {
  const loeschen = new Set(weg)
  const neuNach = new Map(neu.map((e) => [e.kennung, e]))
  const ergebnis: T[] = []
  for (const e of alt) {
    if (loeschen.has(e.kennung) && !neuNach.has(e.kennung)) continue
    ergebnis.push(neuNach.get(e.kennung) ?? e)
    neuNach.delete(e.kennung)
  }
  for (const e of neuNach.values()) ergebnis.push(e)
  return ergebnis
}

/** Änderung auf einen Bestand anwenden (neuer Bestand; unveränderte Listen bleiben dieselben Objekte) */
export function aenderungAnwenden(b: Bestand, a: Aenderung): Bestand {
  const neu: Bestand = { ...b }
  for (const art of EINZELN) {
    const s = a.sichern?.[art] ?? [], l = a.loeschen?.[art] ?? []
    if (s.length > 0 || l.length > 0) (neu[art] as unknown) = ersetzen(b[art] as { kennung: string }[], s as { kennung: string }[], l)
  }
  for (const art of LISTEN) if (a[art] !== undefined) (neu[art] as unknown) = a[art]
  return neu
}

/** Mehrere Änderungen zu einer zusammenfassen (spätere gewinnen) */
export function verbinden(...liste: (Aenderung | null | undefined)[]): Aenderung {
  const z: Aenderung = {}
  for (const a of liste) {
    if (!a) continue
    for (const art of EINZELN) {
      const s = a.sichern?.[art], l = a.loeschen?.[art]
      if (s?.length) {
        z.sichern ??= {}
        const bisher = (z.sichern[art] ?? []) as { kennung: string }[]
        const neu = new Set(s.map((e) => e.kennung))
        ;(z.sichern[art] as unknown) = [...bisher.filter((e) => !neu.has(e.kennung)), ...s]
        if (z.loeschen?.[art]) z.loeschen[art] = z.loeschen[art]!.filter((k) => !neu.has(k))
      }
      if (l?.length) {
        z.loeschen ??= {}
        z.loeschen[art] = [...new Set([...(z.loeschen[art] ?? []), ...l])]
        if (z.sichern?.[art]) (z.sichern[art] as unknown) = (z.sichern[art] as { kennung: string }[]).filter((e) => !l.includes(e.kennung))
      }
    }
    for (const art of LISTEN) if (a[art] !== undefined) (z[art] as unknown) = a[art]
  }
  return z
}

/** Ändert der Satz überhaupt etwas? */
export function istLeer(a: Aenderung): boolean {
  return EINZELN.every((art) => !a.sichern?.[art]?.length && !a.loeschen?.[art]?.length) && LISTEN.every((art) => a[art] === undefined)
}
