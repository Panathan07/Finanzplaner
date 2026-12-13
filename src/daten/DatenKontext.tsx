/**
 * Zugriff der Oberfläche auf die Daten (React-Seite des Stores in `store.ts`).
 *
 * - `useTeile('buchungen', 'konten')`: nur diese Datenarten – die Ansicht zeichnet nur neu, wenn sich eine davon ändert.
 * - `useAktionen()`: Änderungen ausführen (stabile Funktionen, lösen kein Neuzeichnen aus).
 * - `useDaten()`: ganzer Bestand + Aktionen (zeichnet bei jeder Änderung neu – für Formulare und Seltenes).
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Art } from './arten'
import type { Aenderung, Bestand, Bewertung, Buchung, Dauerauftrag, Kategorie, Konto, Vorlage, Wertpapier } from './modelle'
import * as speicher from './speicher'
import * as store from './store'
import type { Quelle } from '../logik/protokoll'

/** Übergang: früher hier definiert */
export { aenderungen } from './ereignisse'

export interface DatenAktionen {
  /** Änderungssatz sichern und anzeigen; `false`, wenn das Sichern fehlgeschlagen ist (Meldung erscheint) */
  ausfuehren: (a: Aenderung, rueckgaengig?: string) => Promise<boolean>
  /** Buchungen anlegen oder ersetzen */
  buchungenSichern: (liste: Buchung[]) => Promise<boolean>
  buchungenLoeschen: (kennungen: string[]) => Promise<boolean>
  auftraegeSichern: (liste: Dauerauftrag[]) => Promise<boolean>
  auftraegeLoeschen: (kennungen: string[]) => Promise<boolean>
  vorlagenSichern: (liste: Vorlage[]) => Promise<boolean>
  vorlagenLoeschen: (kennungen: string[]) => Promise<boolean>
  kategorienSetzen: (liste: Kategorie[]) => Promise<boolean>
  /** Ganze Kontenliste ersetzen */
  kontenSetzen: (liste: Konto[]) => Promise<boolean>
  /** Ganze Wertpapier- bzw. Bewertungsliste ersetzen */
  wertpapiereSetzen: (liste: Wertpapier[]) => Promise<boolean>
  bewertungenSetzen: (liste: Bewertung[]) => Promise<boolean>
  /** Ganzen Bestand ersetzen (Import „Ersetzen“) – meldet eine Änderung */
  bestandErsetzen: (b: Bestand, quelle?: Quelle) => Promise<boolean>
  /** Bestand neu aus dem Speicher lesen (nach Abgleich oder Planer) – meldet keine Änderung */
  neuLaden: (quelle?: Quelle) => Promise<void>
  /** Nach mehreren Schritten (Import, Wiederherstellen): „Rückgängig“ stellt `vorher` wieder her */
  rueckgaengigAnbieten: (text: string, vorher: Bestand) => void
}

const { ausfuehren } = store
/** „Buchung gelöscht“ / „3 Buchungen gelöscht“ */
function anzahlText(n: number, eins: string, mehr: string, was: string): string {
  return n === 1 ? `${eins} ${was}` : `${n} ${mehr} ${was}`
}

const AKTIONEN: DatenAktionen = {
  ausfuehren,
  buchungenSichern: (liste) => ausfuehren({ sichern: { buchungen: liste } }),
  buchungenLoeschen: (kennungen) => ausfuehren({ loeschen: { buchungen: kennungen } }, anzahlText(kennungen.length, 'Buchung', 'Buchungen', 'gelöscht')),
  auftraegeSichern: (liste) => ausfuehren({ sichern: { auftraege: liste } }),
  auftraegeLoeschen: (kennungen) => ausfuehren({ loeschen: { auftraege: kennungen } }, anzahlText(kennungen.length, 'Dauerauftrag', 'Daueraufträge', 'gelöscht')),
  vorlagenSichern: (liste) => ausfuehren({ sichern: { vorlagen: liste } }),
  vorlagenLoeschen: (kennungen) => ausfuehren({ loeschen: { vorlagen: kennungen } }, anzahlText(kennungen.length, 'Vorlage', 'Vorlagen', 'gelöscht')),
  kategorienSetzen: (liste) => ausfuehren({ kategorien: liste }),
  kontenSetzen: (liste) => ausfuehren({ konten: liste }),
  wertpapiereSetzen: (liste) => ausfuehren({ wertpapiere: liste }),
  bewertungenSetzen: (liste) => ausfuehren({ bewertungen: liste }),
  bestandErsetzen: store.ersetzen,
  neuLaden: store.neuLaden,
  rueckgaengigAnbieten: store.rueckgaengigAnbieten,
}

/** Angebot „… · Rückgängig“ für den Hinweis unten (null = keins) */
export function useRueckgaengig(): store.RueckgaengigAngebot | null {
  return useSyncExternalStore(store.rueckgaengigAbonnieren, store.rueckgaengigAngebot)
}

export const rueckgaengigMachen = store.rueckgaengigMachen

/** Füllt den Store einmal mit dem beim Start geladenen Stand */
export function DatenAnbieter({ start, children }: { start: Bestand; children: ReactNode }) {
  useState(() => store.starten(start))
  return <>{children}</>
}

/** Ganzer Bestand */
export function useBestand(): Bestand {
  return useSyncExternalStore(store.abonnieren, store.aktuell)
}

/** Ganzer Bestand + Aktionen (zeichnet bei jeder Änderung neu) */
export function useDaten(): DatenAktionen & { bestand: Bestand } {
  return { bestand: useBestand(), ...AKTIONEN }
}

/** Nur die Aktionen – kein Neuzeichnen bei Datenänderungen */
export function useAktionen(): DatenAktionen {
  return AKTIONEN
}

/**
 * Nur bestimmte Datenarten: Das Ergebnis bleibt dasselbe Objekt, solange sich keine davon ändert –
 * Änderungen an anderen Arten zeichnen die Ansicht nicht neu.
 */
export function useTeile<A extends Art>(...arten: A[]): Pick<Bestand, A> {
  const letzt = useRef<Pick<Bestand, A> | null>(null)
  const schluessel = arten.join()
  const holen = useCallback(() => {
    const b = store.aktuell()
    const alt = letzt.current
    if (alt && arten.every((a) => alt[a] === b[a])) return alt
    const neu = {} as Pick<Bestand, A>
    for (const a of arten) neu[a] = b[a]
    letzt.current = neu
    return neu
  }, [schluessel])
  return useSyncExternalStore(store.abonnieren, holen)
}

/**
 * Ein einzelner gespeicherter Wert (Einstellungen u. Ä.) – wie @AppStorage.
 * Liefert zuerst den Standardwert, dann den gespeicherten.
 */
export function useWert<T>(schluessel: string, standard: T): [T, (w: T) => void] {
  const [w, setW] = useState<T>(standard)
  useEffect(() => {
    let aktiv = true
    void speicher.wert<T>(schluessel).then((x) => { if (aktiv && x !== undefined) setW(x) })
    const neu = (e: Event) => { if ((e as CustomEvent).detail?.schluessel === schluessel) setW((e as CustomEvent).detail.wert) }
    wertAenderungen.addEventListener('wert', neu)
    return () => { aktiv = false; wertAenderungen.removeEventListener('wert', neu) }
  }, [schluessel])
  const setzen = useCallback((x: T) => {
    setW(x)
    void speicher.wertSetzen(schluessel, x)
    wertAenderungen.dispatchEvent(new CustomEvent('wert', { detail: { schluessel, wert: x } }))
  }, [schluessel])
  return [w, setzen]
}

/** Damit mehrere Ansichten mit demselben Wert gleich bleiben */
const wertAenderungen = new EventTarget()
