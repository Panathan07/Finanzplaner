/**
 * Notfall-Sicherung: eine zusätzliche Kopie aller Daten auf diesem Gerät (wie `Notfall-Sicherung.json`
 * in der App). Die Synchronisierung legt sie an, wenn ein Abgleich fehlschlägt oder sich überschneidet:
 *
 *     await notfallSichern(await bestandLaden())
 *
 * Wiederherstellen holt nur Fehlendes zurück – nichts wird gelöscht, nichts verdoppelt.
 */
import { gleich, zusammenfuehren } from '../sync/abgleich'
import { alsBestand, alsSyncDaten } from './bestand'
import { bestandErsetzen, bestandLaden, wert, wertSetzen, type Bestand } from './speicher'
import type { Zeitpunkt } from './modelle'

export const NOTFALL_SCHLUESSEL = 'notfall.sicherung'

/** Gespeicherte Sicherung */
export interface NotfallSicherung {
  datum: Zeitpunkt
  bestand: Bestand
}

/** Kurzinfo für die Anzeige (wie `NotfallStand` in Swift) */
export interface NotfallStand {
  datum: Zeitpunkt
  buchungen: number
}

/** Meldet `gesichert` (detail: NotfallStand) bzw. `wiederhergestellt` – für die Oberfläche */
export const notfallAenderungen = new EventTarget()

function stand(s: NotfallSicherung): NotfallStand {
  return { datum: s.datum, buchungen: s.bestand.buchungen.length }
}

/** Schreibt die Sicherung sofort und gibt den neuen Stand zurück */
export async function notfallSichern(bestand: Bestand, jetzt: Zeitpunkt = Date.now()): Promise<NotfallStand> {
  const s: NotfallSicherung = { datum: jetzt, bestand }
  await wertSetzen(NOTFALL_SCHLUESSEL, s)
  const neu = stand(s)
  notfallAenderungen.dispatchEvent(new CustomEvent<NotfallStand>('gesichert', { detail: neu }))
  return neu
}

/** Die gespeicherte Sicherung (oder null, wenn es keine gibt) */
export async function notfallLesen(): Promise<NotfallSicherung | null> {
  const s = await wert<NotfallSicherung>(NOTFALL_SCHLUESSEL)
  return s && s.bestand ? s : null
}

/** Nur Datum und Anzahl der Buchungen (für die Anzeige) */
export async function notfallStandLesen(): Promise<NotfallStand | null> {
  const s = await notfallLesen()
  return s ? stand(s) : null
}

/** Wie viele Einträge sind neu oder anders als vorher? */
function aenderungenZaehlen(vorher: Bestand, nachher: Bestand): number {
  let anzahl = 0
  const zaehlen = <T>(alt: T[], neu: T[], kennung: (e: T) => string) => {
    const altNach = new Map(alt.map((e) => [kennung(e), e]))
    for (const e of neu) {
      const a = altNach.get(kennung(e))
      if (a === undefined || !gleich(a, e)) anzahl++
    }
  }
  zaehlen(vorher.buchungen, nachher.buchungen, (e) => e.kennung)
  zaehlen(vorher.auftraege, nachher.auftraege, (e) => e.kennung)
  zaehlen(vorher.vorlagen, nachher.vorlagen, (e) => e.kennung)
  zaehlen(vorher.kategorien, nachher.kategorien, (e) => e.id)
  return anzahl
}

export interface WiederherstellenErgebnis {
  /** Anzahl der zurückgeholten bzw. geänderten Einträge */
  anzahl: number
  /** Text wie in der App */
  meldung: string
}

/**
 * Holt fehlende Einträge aus der Notfall-Sicherung zurück – löscht nichts und verdoppelt nichts
 * (gleiche Einträge werden an Kennung bzw. Inhalt erkannt).
 *
 * `ersetzen` schreibt das Ergebnis – in der Oberfläche `bestandErsetzen` aus `useDaten()`,
 * damit die Ansicht sofort aktualisiert und die Synchronisierung benachrichtigt wird.
 * Ohne Angabe wird direkt in den Speicher geschrieben.
 */
export async function notfallWiederherstellen(
  ersetzen: (b: Bestand) => Promise<void> = bestandErsetzen,
): Promise<WiederherstellenErgebnis> {
  const sicherung = await notfallLesen()
  if (!sicherung) return { anzahl: 0, meldung: 'Es gibt keine Notfall-Sicherung.' }
  const aktuell = await bestandLaden()
  const zusammen = alsBestand(zusammenfuehren(null, alsSyncDaten(aktuell), alsSyncDaten(sicherung.bestand), false))
  const anzahl = aenderungenZaehlen(aktuell, zusammen)
  if (anzahl > 0) await ersetzen(zusammen)
  notfallAenderungen.dispatchEvent(new Event('wiederhergestellt'))
  return {
    anzahl,
    meldung: anzahl > 0
      ? `${anzahl} Einträge aus der Notfall-Sicherung zurückgeholt.`
      : 'Die Notfall-Sicherung enthält nichts, was fehlt.',
  }
}
