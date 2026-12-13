/**
 * Zentraler Zugriff auf alle Daten für die Oberfläche.
 *
 * - `useDaten()` liefert den aktuellen Bestand und Aktionen zum Ändern.
 * - Jede Änderung ist ein Änderungssatz (`Aenderung`): erst in EINER IndexedDB-Transaktion gesichert, dann angezeigt.
 *   Schlägt das Sichern fehl, bleibt die Anzeige beim gespeicherten Stand und es erscheint eine Meldung.
 * - Nach jeder Änderung durch den Nutzer wird `aenderungen` (daten/ereignisse) benachrichtigt – für Sync und Sicherung.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Aenderung, Bestand, Bewertung, Buchung, Dauerauftrag, Kategorie, Konto, Vorlage, Wertpapier } from './modelle'
import { aenderungAnwenden, istLeer } from '../logik/aenderung'
import * as speicher from './speicher'
import { aenderungMelden as melden, fehlerGrund, fehlerMelden } from './ereignisse'

/** Übergang: früher hier definiert */
export { aenderungen } from './ereignisse'

export interface DatenAktionen {
  bestand: Bestand
  /** Änderungssatz sichern und anzeigen; `false`, wenn das Sichern fehlgeschlagen ist (Meldung erscheint) */
  ausfuehren: (a: Aenderung) => Promise<boolean>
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
  bestandErsetzen: (b: Bestand) => Promise<boolean>
  /** Bestand neu aus dem Speicher lesen (nach Abgleich oder Planer) – meldet keine Änderung */
  neuLaden: () => Promise<void>
}

const Kontext = createContext<DatenAktionen | null>(null)

export function DatenAnbieter({ start, children }: { start: Bestand; children: ReactNode }) {
  const [bestand, setBestand] = useState<Bestand>(start)

  const neuLaden = useCallback(async () => setBestand(await speicher.bestandLaden()), [])

  const aktionen = useMemo<Omit<DatenAktionen, 'bestand' | 'neuLaden'>>(() => {
    async function ausfuehren(a: Aenderung): Promise<boolean> {
      if (istLeer(a)) return true
      try {
        await speicher.anwenden(a)
      } catch (e) {
        console.error(e)
        fehlerMelden(`Konnte nicht gespeichert werden. ${fehlerGrund(e)}`)
        return false
      }
      setBestand((b) => aenderungAnwenden(b, a))
      melden()
      return true
    }
    return {
      ausfuehren,
      buchungenSichern: (liste) => ausfuehren({ sichern: { buchungen: liste } }),
      buchungenLoeschen: (kennungen) => ausfuehren({ loeschen: { buchungen: kennungen } }),
      auftraegeSichern: (liste) => ausfuehren({ sichern: { auftraege: liste } }),
      auftraegeLoeschen: (kennungen) => ausfuehren({ loeschen: { auftraege: kennungen } }),
      vorlagenSichern: (liste) => ausfuehren({ sichern: { vorlagen: liste } }),
      vorlagenLoeschen: (kennungen) => ausfuehren({ loeschen: { vorlagen: kennungen } }),
      kategorienSetzen: (liste) => ausfuehren({ kategorien: liste }),
      kontenSetzen: (liste) => ausfuehren({ konten: liste }),
      wertpapiereSetzen: (liste) => ausfuehren({ wertpapiere: liste }),
      bewertungenSetzen: (liste) => ausfuehren({ bewertungen: liste }),
      async bestandErsetzen(neu) {
        try {
          await speicher.bestandErsetzen(neu)
        } catch (e) {
          console.error(e)
          fehlerMelden(`Konnte nicht gespeichert werden. ${fehlerGrund(e)}`)
          setBestand(await speicher.bestandLaden())
          return false
        }
        setBestand(neu)
        melden()
        return true
      },
    }
  }, [])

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
