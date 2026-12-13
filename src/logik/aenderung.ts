/** Änderungssätze (siehe `Aenderung` in modelle.ts): anwenden, verbinden, zählen – rein, ohne Speicher */
import { EINTRAG_ARTEN, ERSETZBARE_ARTEN } from '../daten/arten'
import type { Aenderung, Bestand } from '../daten/modelle'

type MitKennung = { kennung: string }

function ersetzen<T extends MitKennung>(alt: readonly T[], neu: readonly T[], weg: readonly string[]): T[] {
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

/**
 * Änderung auf einen Bestand anwenden (neuer Bestand; unveränderte Listen bleiben dieselben Objekte).
 * Erst ganze Listen ersetzen, dann einzelne Einträge löschen und sichern.
 */
export function aenderungAnwenden(b: Bestand, a: Aenderung): Bestand {
  const neu: Bestand = { ...b }
  const listen = neu as unknown as Record<string, unknown[]>
  for (const art of ERSETZBARE_ARTEN) if (a[art] !== undefined) listen[art] = a[art]
  for (const art of EINTRAG_ARTEN) {
    const s = a.sichern?.[art] ?? [], l = a.loeschen?.[art] ?? []
    if (s.length > 0 || l.length > 0) listen[art] = ersetzen(listen[art] as MitKennung[], s as MitKennung[], l)
  }
  return neu
}

/** Mehrere Änderungen zu einer zusammenfassen (spätere gewinnen) */
export function verbinden(...liste: (Aenderung | null | undefined)[]): Aenderung {
  const z: Aenderung = {}
  const sichern = () => (z.sichern ??= {}) as Record<string, MitKennung[] | undefined>
  const loeschen = () => (z.loeschen ??= {}) as Record<string, string[] | undefined>
  for (const a of liste) {
    if (!a) continue
    // Eine ganze Liste ersetzt alles, was vorher einzeln an dieser Art geändert wurde
    for (const art of ERSETZBARE_ARTEN) {
      if (a[art] === undefined) continue
      ;(z as Record<string, unknown>)[art] = a[art]
      if (z.sichern && art in z.sichern) delete (z.sichern as Record<string, unknown>)[art]
      if (z.loeschen && art in z.loeschen) delete (z.loeschen as Record<string, unknown>)[art]
    }
    for (const art of EINTRAG_ARTEN) {
      const s = a.sichern?.[art] as MitKennung[] | undefined, l = a.loeschen?.[art]
      if (s?.length) {
        const neu = new Set(s.map((e) => e.kennung))
        sichern()[art] = [...(sichern()[art] ?? []).filter((e) => !neu.has(e.kennung)), ...s]
        if (z.loeschen?.[art]) loeschen()[art] = z.loeschen[art]!.filter((k) => !neu.has(k))
      }
      if (l?.length) {
        loeschen()[art] = [...new Set([...(z.loeschen?.[art] ?? []), ...l])]
        if (z.sichern?.[art]) sichern()[art] = sichern()[art]!.filter((e) => !l.includes(e.kennung))
      }
    }
  }
  return z
}

/** Ändert der Satz überhaupt etwas? */
export function istLeer(a: Aenderung): boolean {
  return EINTRAG_ARTEN.every((art) => !a.sichern?.[art]?.length && !a.loeschen?.[art]?.length)
    && ERSETZBARE_ARTEN.every((art) => a[art] === undefined)
}
