/**
 * Änderungsprotokoll (rein): was hat eine Änderung, ein Abgleich oder ein Import am Bestand geändert?
 * Gezählt wird je Datenart neu / geändert / gelöscht, dazu ein paar Namen als Beispiel.
 */
import { ALLE_ARTEN, EINTRAG_ARTEN, ERSETZBARE_ARTEN, kennungVon, type Art } from '../daten/arten'
import type { Aenderung, Bestand } from '../daten/modelle'

export type Quelle = 'Eingabe' | 'Rückgängig' | 'Abgleich' | 'Planer' | 'Import' | 'Wiederherstellen' | 'Neu geladen'

export interface Zaehlung { neu: number; geaendert: number; geloescht: number }

export interface ProtokollEintrag {
  zeit: number
  quelle: Quelle
  /** nur Arten mit Änderungen */
  arten: Partial<Record<Art, Zaehlung>>
  /** bis zu drei Namen betroffener Einträge */
  beispiele: string[]
}

export const PROTOKOLL_LAENGE = 100
const BEISPIELE = 3

const NAMEN: Record<Art, [string, string]> = {
  buchungen: ['Buchung', 'Buchungen'],
  auftraege: ['Dauerauftrag', 'Daueraufträge'],
  vorlagen: ['Vorlage', 'Vorlagen'],
  kategorien: ['Kategorie', 'Kategorien'],
  konten: ['Konto', 'Konten'],
  wertpapiere: ['Wertpapier', 'Wertpapiere'],
  bewertungen: ['Wert', 'Werte'],
}

/** Anzeigename eines Eintrags fürs Protokoll (Bewertungen haben keinen eigenen) */
function name(art: Art, e: unknown): string | null {
  const x = e as { titel?: string; kategorie?: string; name?: string }
  if (art === 'bewertungen') return null
  if (x.titel !== undefined) return x.titel.trim() || x.kategorie || null
  return x.name ?? null
}

class Sammler {
  arten: Partial<Record<Art, Zaehlung>> = {}
  beispiele: string[] = []
  zaehlen(art: Art, was: keyof Zaehlung, e: unknown) {
    const z = (this.arten[art] ??= { neu: 0, geaendert: 0, geloescht: 0 })
    z[was]++
    const n = name(art, e)
    if (n && this.beispiele.length < BEISPIELE && !this.beispiele.includes(n)) this.beispiele.push(n)
  }
  /** Ganze Liste alt → neu vergleichen */
  liste(art: Art, alt: readonly unknown[], neu: readonly unknown[]) {
    if (alt === neu) return
    const vorher = new Map(alt.map((e) => [kennungVon(art, e), e]))
    for (const e of neu) {
      const k = kennungVon(art, e)
      const o = vorher.get(k)
      if (o === undefined) this.zaehlen(art, 'neu', e)
      else if (o !== e && JSON.stringify(o) !== JSON.stringify(e)) this.zaehlen(art, 'geaendert', e)
      vorher.delete(k)
    }
    for (const e of vorher.values()) this.zaehlen(art, 'geloescht', e)
  }
  eintrag(zeit: number, quelle: Quelle): ProtokollEintrag | null {
    return Object.keys(this.arten).length === 0 ? null : { zeit, quelle, arten: this.arten, beispiele: this.beispiele }
  }
}

/** Was ein Änderungssatz an `b` ändert (ohne den ganzen Bestand zu vergleichen); null = nichts */
export function ausAenderung(b: Bestand, a: Aenderung, quelle: Quelle, zeit = Date.now()): ProtokollEintrag | null {
  const s = new Sammler()
  const listen = b as unknown as Record<Art, { kennung: string }[]>
  for (const art of ERSETZBARE_ARTEN) if (a[art] !== undefined) s.liste(art, b[art], a[art]!)
  for (const art of EINTRAG_ARTEN) {
    if ((a as Record<string, unknown>)[art] !== undefined) continue
    const neu = (a.sichern?.[art] ?? []) as { kennung: string }[]
    const weg = a.loeschen?.[art] ?? []
    if (neu.length === 0 && weg.length === 0) continue
    const vorher = new Map(listen[art].map((e) => [e.kennung, e]))
    for (const e of neu) {
      const o = vorher.get(e.kennung)
      if (!o) s.zaehlen(art, 'neu', e)
      else if (JSON.stringify(o) !== JSON.stringify(e)) s.zaehlen(art, 'geaendert', e)
    }
    const gesichert = new Set(neu.map((e) => e.kennung))
    for (const k of weg) {
      const o = vorher.get(k)
      if (o && !gesichert.has(k)) s.zaehlen(art, 'geloescht', o)
    }
  }
  return s.eintrag(zeit, quelle)
}

/** Unterschied zweier ganzer Bestände (nach Abgleich, Import, Neuladen); null = gleich */
export function unterschied(alt: Bestand, neu: Bestand, quelle: Quelle, zeit = Date.now()): ProtokollEintrag | null {
  const s = new Sammler()
  for (const art of ALLE_ARTEN) s.liste(art, alt[art], neu[art])
  return s.eintrag(zeit, quelle)
}

/** „2 Buchungen neu, 1 geändert · 1 Konto gelöscht“ */
export function protokollText(e: Pick<ProtokollEintrag, 'arten'>): string {
  return ALLE_ARTEN.flatMap((art) => {
    const z = e.arten[art]
    if (!z) return []
    const teile: string[] = []
    const [eins, mehr] = NAMEN[art]
    const erst = (n: number) => `${n} ${n === 1 ? eins : mehr}`
    for (const [n, wort] of [[z.neu, 'neu'], [z.geaendert, 'geändert'], [z.geloescht, 'gelöscht']] as const) {
      if (n > 0) teile.push(teile.length === 0 ? `${erst(n)} ${wort}` : `${n} ${wort}`)
    }
    return [teile.join(', ')]
  }).join(' · ')
}

/** Neuen Eintrag vorn anfügen, höchstens `PROTOKOLL_LAENGE` behalten */
export function anfuegen(liste: readonly ProtokollEintrag[], e: ProtokollEintrag): ProtokollEintrag[] {
  return [e, ...liste].slice(0, PROTOKOLL_LAENGE)
}
