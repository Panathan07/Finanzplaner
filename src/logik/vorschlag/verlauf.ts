/** Kategorie-Vorschlag: abgelehnte Vorschläge und Verlauf früherer Buchungen */
import { FALLBACK, type Buchung, type BuchungsTyp } from '../../daten/modelle'
import { type Ergebnis, laenge, normalisiert } from './hilfen'

/** Schlüssel, unter dem die Swift-App die abgelehnten Namen speichert (UserDefaults) */
export const ABGELEHNT_SCHLUESSEL = 'kategorieVorschlag.abgelehnt'

/**
 * Schlüssel für einen abgelehnten Vorschlag – wie in Swift einfach der (unveränderte) Name der
 * vorgeschlagenen neuen Kategorie. Nur `neu`-Vorschläge können abgelehnt werden.
 */
export function ablehnungsSchluessel(e: Ergebnis | { name: string }): string {
  return e.name
}

/** Neuer Satz mit dem abgelehnten Namen (wie `ablehnen`) */
export function ablehnen(abgelehnt: ReadonlySet<string>, name: string): Set<string> {
  return new Set(abgelehnt).add(name)
}

/** Speicherform wie in Swift: sortiertes Array */
export function abgelehntAlsListe(abgelehnt: ReadonlySet<string>): string[] {
  return [...abgelehnt].sort()
}

// MARK: - Verlauf (frühere Buchungen)

/** "typ|bezeichnung" → Kategorie → Gewicht */
export type Verlauf = Map<string, Map<string, number>>

const HALBES_JAHR_MS = 182 * 86_400 * 1000

/** Welche Kategorien wurden für welche Bezeichnung benutzt – je Typ. Neuere Buchungen zählen doppelt. */
export function verlaufAus(buchungen: readonly Buchung[], jetzt: number = Date.now()): Verlauf {
  const halbesJahr = jetzt - HALBES_JAHR_MS
  const eintraege: Verlauf = new Map()
  for (const b of buchungen) {
    const t = normalisiert(b.titel)
    if (laenge(t) < 2 || b.kategorie === FALLBACK || (b.gegenkonto !== undefined && b.gegenkonto !== null)) continue
    const schluessel = b.typ + '|' + t
    let gewichte = eintraege.get(schluessel)
    if (!gewichte) eintraege.set(schluessel, (gewichte = new Map()))
    gewichte.set(b.kategorie, (gewichte.get(b.kategorie) ?? 0) + (b.datum > halbesJahr ? 2 : 1))
  }
  return eintraege
}

/** Je Verlauf und Typ: Bezeichnungen mit ihrem ersten Wort – einmal vorbereitet statt bei jedem Vorschlag (Import: tausende) */
interface Vorbereitet { groesse: number; je: Map<string, { t: string; erstes: string; gewichte: Map<string, number> }[]> }
const vorbereitet = new WeakMap<Verlauf, Vorbereitet>()

function eintraegeFuer(verlauf: Verlauf, praefix: string) {
  let v = vorbereitet.get(verlauf)
  if (!v || v.groesse !== verlauf.size) vorbereitet.set(verlauf, (v = { groesse: verlauf.size, je: new Map() }))
  let liste = v.je.get(praefix)
  if (!liste) {
    liste = []
    for (const [schluessel, gewichte] of verlauf) {
      if (!schluessel.startsWith(praefix)) continue
      const t = schluessel.slice(praefix.length)
      liste.push({ t, erstes: t.split(' ').filter((x) => x !== '')[0] ?? t, gewichte })
    }
    v.je.set(praefix, liste)
  }
  return liste
}

export function ausVerlauf(text: string, woerter: string[], typ: BuchungsTyp, verlauf: Verlauf, vorhandene: string[]): string | null {
  const praefix = typ + '|'
  // Höchstes Gewicht; bei Gleichstand der alphabetisch kleinere Name
  const beste = (gewichte: Map<string, number>): string | null => {
    let best: [string, number] | null = null
    for (const [k, w] of gewichte) {
      if (!vorhandene.includes(k)) continue
      if (!best || w > best[1] || (w === best[1] && k < best[0])) best = [k, w]
    }
    return best ? best[0] : null
  }

  // Genau gleiche Bezeichnung
  const genau = verlauf.get(praefix + text)
  if (genau) {
    const k = beste(genau)
    if (k !== null) return k
  }

  // Ähnliche: eine beginnt mit der anderen („Rew“ → „Rewe“, „Rewe Berlin“ → „Rewe“) oder gleiches erstes Wort
  if (laenge(text) < 3) return null
  const erstes = woerter[0] ?? text
  const erstesZaehlt = laenge(erstes) >= 3
  const summe = new Map<string, number>()
  for (const { t, erstes: tErstes, gewichte } of eintraegeFuer(verlauf, praefix)) {
    const aehnlich = t.startsWith(text) || text.startsWith(t + ' ') || (erstesZaehlt && tErstes === erstes)
    if (!aehnlich) continue
    for (const [k, w] of gewichte) summe.set(k, (summe.get(k) ?? 0) + w)
  }
  return beste(summe)
}
