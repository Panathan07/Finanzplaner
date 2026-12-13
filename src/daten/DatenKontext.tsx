/**
 * Zentraler Zugriff auf alle Daten für die Oberfläche (ersetzt @Query/@Environment(\.modelContext)).
 *
 * - `useDaten()` liefert den aktuellen Bestand und Aktionen zum Ändern.
 * - Jede Änderung wird sofort im Zustand gezeigt und dann in IndexedDB gesichert.
 * - Nach jeder Änderung durch den Nutzer wird `aenderungen` benachrichtigt (für die Synchronisierung).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Bewertung, Buchung, Dauerauftrag, Kategorie, Konto, Vorlage, Wertpapier } from './modelle'
import * as speicher from './speicher'
import type { Bestand } from './speicher'

/** Wird bei jeder Änderung durch den Nutzer ausgelöst (nicht bei Übernahme aus dem Abgleich) */
export const aenderungen = new EventTarget()

function melden() {
  aenderungen.dispatchEvent(new Event('geaendert'))
}

export interface DatenAktionen {
  bestand: Bestand
  /** Buchungen anlegen oder ersetzen */
  buchungenSichern: (liste: Buchung[]) => Promise<void>
  buchungenLoeschen: (kennungen: string[]) => Promise<void>
  auftraegeSichern: (liste: Dauerauftrag[]) => Promise<void>
  auftraegeLoeschen: (kennungen: string[]) => Promise<void>
  vorlagenSichern: (liste: Vorlage[]) => Promise<void>
  vorlagenLoeschen: (kennungen: string[]) => Promise<void>
  kategorienSetzen: (liste: Kategorie[]) => Promise<void>
  /** Ganze Kontenliste ersetzen */
  kontenSetzen: (liste: Konto[]) => Promise<void>
  /** Ganze Wertpapier- bzw. Bewertungsliste ersetzen */
  wertpapiereSetzen: (liste: Wertpapier[]) => Promise<void>
  bewertungenSetzen: (liste: Bewertung[]) => Promise<void>
  /** Ganzen Bestand ersetzen (Import „Ersetzen“) – meldet eine Änderung */
  bestandErsetzen: (b: Bestand) => Promise<void>
  /** Bestand neu aus dem Speicher lesen (nach Abgleich oder Planer) – meldet keine Änderung */
  neuLaden: () => Promise<void>
}

const Kontext = createContext<DatenAktionen | null>(null)

function ersetzen<T extends { kennung: string }>(alt: T[], neu: T[]): T[] {
  const neuNach = new Map(neu.map((e) => [e.kennung, e]))
  const ergebnis = alt.map((e) => neuNach.get(e.kennung) ?? e)
  const vorhanden = new Set(alt.map((e) => e.kennung))
  for (const e of neu) if (!vorhanden.has(e.kennung)) ergebnis.push(e)
  return ergebnis
}

export function DatenAnbieter({ start, children }: { start: Bestand; children: ReactNode }) {
  const [bestand, setBestand] = useState<Bestand>(start)

  const neuLaden = useCallback(async () => setBestand(await speicher.bestandLaden()), [])

  const aktionen = useMemo<Omit<DatenAktionen, 'bestand' | 'neuLaden'>>(() => ({
    async buchungenSichern(liste) {
      setBestand((b) => ({ ...b, buchungen: ersetzen(b.buchungen, liste) }))
      await speicher.sichern('buchungen', liste)
      melden()
    },
    async buchungenLoeschen(kennungen) {
      const weg = new Set(kennungen)
      setBestand((b) => ({ ...b, buchungen: b.buchungen.filter((e) => !weg.has(e.kennung)) }))
      await speicher.loeschen('buchungen', kennungen)
      melden()
    },
    async auftraegeSichern(liste) {
      setBestand((b) => ({ ...b, auftraege: ersetzen(b.auftraege, liste) }))
      await speicher.sichern('auftraege', liste)
      melden()
    },
    async auftraegeLoeschen(kennungen) {
      const weg = new Set(kennungen)
      setBestand((b) => ({ ...b, auftraege: b.auftraege.filter((e) => !weg.has(e.kennung)) }))
      await speicher.loeschen('auftraege', kennungen)
      melden()
    },
    async vorlagenSichern(liste) {
      setBestand((b) => ({ ...b, vorlagen: ersetzen(b.vorlagen, liste) }))
      await speicher.sichern('vorlagen', liste)
      melden()
    },
    async vorlagenLoeschen(kennungen) {
      const weg = new Set(kennungen)
      setBestand((b) => ({ ...b, vorlagen: b.vorlagen.filter((e) => !weg.has(e.kennung)) }))
      await speicher.loeschen('vorlagen', kennungen)
      melden()
    },
    async kategorienSetzen(liste) {
      setBestand((b) => ({ ...b, kategorien: liste }))
      await speicher.kategorienSichern(liste)
      melden()
    },
    async kontenSetzen(liste) {
      setBestand((b) => ({ ...b, konten: liste }))
      await speicher.kontenSichern(liste)
      melden()
    },
    async wertpapiereSetzen(liste) {
      setBestand((b) => ({ ...b, wertpapiere: liste }))
      await speicher.wertpapiereSichern(liste)
      melden()
    },
    async bewertungenSetzen(liste) {
      setBestand((b) => ({ ...b, bewertungen: liste }))
      await speicher.bewertungenSichern(liste)
      melden()
    },
    async bestandErsetzen(neu) {
      setBestand(neu)
      await speicher.bestandErsetzen(neu)
      melden()
    },
  }), [])

  const wert = useMemo(() => ({ bestand, neuLaden, ...aktionen }), [bestand, neuLaden, aktionen])
  return <Kontext.Provider value={wert}>{children}</Kontext.Provider>
}

export function useDaten(): DatenAktionen {
  const k = useContext(Kontext)
  if (!k) throw new Error('useDaten außerhalb von <DatenAnbieter>')
  return k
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
