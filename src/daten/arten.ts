/**
 * Register der Datenarten – die EINE Stelle, an der steht, welche Daten es gibt.
 *
 * Speicher, Abgleich, Sync, Sicherung und Änderungssätze laufen über diese Listen statt über
 * handgeschriebene Aufzählungen. Eine neue Datenart braucht damit nur noch:
 *   1. den Typ in `modelle.ts` (Feld in `Bestand`),
 *   2. einen Eintrag hier (die Prüfung unten meldet sonst einen Typfehler),
 *   3. eine Speicher-Migration, falls sie einen eigenen Store bekommt.
 *
 * Rein, ohne Speicher – darf von logik/ und anwendung/ benutzt werden.
 */
import type { Aenderung, Bestand, EintragArten, Kategorie } from './modelle'

/** Arten aus einzelnen Einträgen mit `kennung`: eigener Store, Abgleich je Eintrag, Reihenfolge egal */
export const EINTRAG_ARTEN = ['buchungen', 'auftraege', 'vorlagen', 'konten', 'wertpapiere', 'bewertungen'] as const
export type EintragArt = (typeof EINTRAG_ARTEN)[number]

/** Arten, die als ganze Liste gespeichert werden, weil die Reihenfolge zum Inhalt gehört */
export const LISTEN_ARTEN = ['kategorien'] as const
export type ListenArt = (typeof LISTEN_ARTEN)[number]

export type Art = EintragArt | ListenArt

/** Arten, die ein Änderungssatz auch als ganze Liste ersetzen kann (`{ konten: [...] }`) */
export const ERSETZBARE_ARTEN = ['kategorien', 'konten', 'wertpapiere', 'bewertungen'] as const
export type ErsetzbareArt = (typeof ERSETZBARE_ARTEN)[number]

/** Alle Arten in fester Reihenfolge (so auch in der Prüfsumme der Sicherung) */
export const ALLE_ARTEN: readonly Art[] = ['buchungen', 'auftraege', 'vorlagen', 'kategorien', 'konten', 'wertpapiere', 'bewertungen']

/** Typ eines Eintrags je Art, z. B. `Eintrag<'konten'>` = `Konto` */
export type Eintrag<A extends Art> = Bestand[A][number]

/**
 * Arten, die erst nach der ersten Version dazukamen: In der Prüfsumme der Sicherung zählen sie nur,
 * wenn es Einträge gibt – so bleiben Prüfsummen älterer Sicherungen vergleichbar.
 */
export const SPAETER_DAZU: ReadonlySet<Art> = new Set<Art>(['konten', 'wertpapiere', 'bewertungen'])

/** Kennung eines Eintrags (Kategorien heißen `id`, alle anderen `kennung`) */
export function kennungVon(art: Art, e: unknown): string {
  return art === 'kategorien' ? (e as Kategorie).id : (e as { kennung: string }).kennung
}

export function leererBestand(): Bestand {
  return { buchungen: [], auftraege: [], vorlagen: [], kategorien: [], konten: [], wertpapiere: [], bewertungen: [] }
}

/** Bestand aus fremder Quelle (Sicherungsdatei, ältere Version): fehlende oder kaputte Listen werden leer */
export function bestandAuffuellen(roh: Partial<Record<Art, unknown>> | null | undefined): Bestand {
  const b = leererBestand() as unknown as Record<Art, unknown[]>
  for (const art of ALLE_ARTEN) {
    const liste = roh?.[art]
    if (Array.isArray(liste)) b[art] = liste
  }
  return b as unknown as Bestand
}

// Prüfung zur Übersetzungszeit: Register und `Bestand` haben genau dieselben Felder
// (und die Einzel-Arten stimmen mit denen im Änderungssatz überein)
type Fehlend = Exclude<keyof Bestand, Art> | Exclude<Art, keyof Bestand>
  | Exclude<EintragArt, EintragArten> | Exclude<EintragArten, EintragArt>
  | Exclude<ErsetzbareArt, keyof Aenderung> | Exclude<keyof Aenderung, ErsetzbareArt | 'sichern' | 'loeschen'>
export const REGISTER_VOLLSTAENDIG: [Fehlend] extends [never] ? true : never = true
