/**
 * Anwendungsfälle für Daueraufträge: jede Funktion ist rein und liefert EINEN Änderungssatz,
 * der in einer Transaktion gesichert wird (Auftrag und eingetragene Buchungen zusammen oder gar nicht).
 */
import { neueKennung, type Aenderung, type Bestand, type Bewertung, type Dauerauftrag } from '../daten/modelle'
import { tagesAnfang } from '../logik/datum'
import { aufBuchungenAnwenden, faelligeBuchungen, fortsetzen, termine } from '../logik/planer'

/** Angaben aus dem Formular (ohne Kennung und Buchungsstand) */
export type AuftragFelder = Omit<Dauerauftrag, 'kennung' | 'pausiert' | 'gebuchtBis' | 'erstelltAm'>

export interface AuftragEingabe {
  felder: AuftragFelder
  /** gewünschter Zustand „pausiert“ (nur beim Bearbeiten wirksam) */
  pausiert: boolean
  /** Neuer Auftrag: Termine vor heute als Buchungen eintragen? */
  nachbuchen: boolean
  /** Bearbeiten: Änderungen auch auf schon eingetragene Buchungen übertragen? */
  aufBisherige: boolean
}

/**
 * Fällige Termine der Aufträge eintragen (wie Planer.ausfuehren):
 * neue Buchungen und die Aufträge mit fortgeschriebenem `gebuchtBis`.
 */
export function faelligEintragen(
  auftraege: Dauerauftrag[],
  bewertungen: readonly Bewertung[] = [],
  jetzt = Date.now(),
): Aenderung {
  const neu = faelligeBuchungen(auftraege, jetzt, bewertungen)
  if (neu.buchungen.length === 0 && neu.auftraege.length === 0) return {}
  return { sichern: { buchungen: neu.buchungen, auftraege: neu.auftraege } }
}

/** Ein Auftrag plus seine heute fälligen Termine (der Auftrag wird immer gesichert) */
function mitFaelligen(auftrag: Dauerauftrag, bewertungen: readonly Bewertung[], jetzt: number) {
  const faellig = faelligeBuchungen([auftrag], jetzt, bewertungen)
  return { auftrag: faellig.auftraege[0] ?? auftrag, buchungen: faellig.buchungen }
}

/**
 * Formular sichern: neuen Auftrag anlegen oder bestehenden ändern, fällige Termine sofort eintragen
 * und auf Wunsch die Korrektur auf bisherige Buchungen übertragen.
 */
export function dauerauftragSichern(
  bestand: Pick<Bestand, 'buchungen' | 'bewertungen'>,
  alt: Dauerauftrag | null,
  eingabe: AuftragEingabe,
  jetzt = Date.now(),
): { aenderung: Aenderung; auftrag: Dauerauftrag } {
  const felder = { ...eingabe.felder, start: tagesAnfang(eingabe.felder.start) }
  const gestern = tagesAnfang(jetzt) - 1000

  let neu: Dauerauftrag
  if (alt) {
    neu = { ...alt, ...felder }
    neu = alt.pausiert && !eingabe.pausiert ? fortsetzen(neu, jetzt) : { ...neu, pausiert: eingabe.pausiert }
  } else {
    neu = { kennung: neueKennung(), ...felder, pausiert: false, gebuchtBis: null, erstelltAm: jetzt }
    // Termine vor heute als „erledigt“ markieren
    if (!eingabe.nachbuchen) neu.gebuchtBis = termine(neu, null, gestern).at(-1) ?? null
  }

  const { auftrag, buchungen } = mitFaelligen(neu, bestand.bewertungen ?? [], jetzt)
  const korrigiert = alt && eingabe.aufBisherige ? aufBuchungenAnwenden(alt, neu, bestand.buchungen) : []
  return {
    aenderung: { sichern: { auftraege: [auftrag], buchungen: [...korrigiert, ...buchungen] } },
    auftrag,
  }
}

/** Auftrag löschen – auf Wunsch mit allen Buchungen, die aus ihm entstanden sind */
export function dauerauftragLoeschen(
  bestand: Pick<Bestand, 'buchungen'>,
  auftrag: Dauerauftrag,
  mitBuchungen: boolean,
): Aenderung {
  const kennung = auftrag.kennung.toUpperCase()
  const buchungen = mitBuchungen
    ? bestand.buchungen.filter((b) => b.dauerauftragID?.toUpperCase() === kennung).map((b) => b.kennung)
    : []
  return { loeschen: { auftraege: [auftrag.kennung], buchungen } }
}

/** Pausierten Auftrag fortsetzen (verpasste Termine werden übersprungen) und heute Fälliges eintragen */
export function fortsetzenUndEintragen(
  bestand: Pick<Bestand, 'bewertungen'>,
  auftrag: Dauerauftrag,
  jetzt = Date.now(),
): Aenderung {
  const r = mitFaelligen(fortsetzen(auftrag, jetzt), bestand.bewertungen ?? [], jetzt)
  return { sichern: { auftraege: [r.auftrag], buchungen: r.buchungen } }
}

/** Auftrag pausieren */
export function pausieren(auftrag: Dauerauftrag): Aenderung {
  return { sichern: { auftraege: [{ ...auftrag, pausiert: true }] } }
}
