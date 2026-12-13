/**
 * Anwendungsfälle für Buchungen und Vorlagen: reine Funktionen, die je EINEN Änderungssatz liefern.
 */
import type { Aenderung, Bestand, Buchung, Dauerauftrag, Vorlage, Zeitpunkt } from '../daten/modelle'
import { buchungAusVorlage, type KontenBestand } from '../logik/monatHilfen'
import { faelligeBuchungen } from '../logik/planer'

/**
 * Buchung sichern. Mit `auftrag` (Wiederholung gewählt) wird der Dauerauftrag mit angelegt:
 * die Buchung ist sein erster Termin, liegt sie zurück, werden die Termine bis heute ergänzt.
 */
export function buchungSichern(
  bestand: Pick<Bestand, 'bewertungen'>,
  buchung: Buchung,
  auftrag: Dauerauftrag | null = null,
  jetzt = Date.now(),
): Aenderung {
  if (!auftrag) return { sichern: { buchungen: [buchung] } }
  const erster: Buchung = { ...buchung, dauerauftragID: auftrag.kennung, wiederkehrend: false }
  const faellig = faelligeBuchungen([auftrag], jetzt, bestand.bewertungen)
  return {
    sichern: {
      auftraege: [faellig.auftraege[0] ?? auftrag],
      buchungen: [erster, ...faellig.buchungen],
    },
  }
}

/**
 * Vorlage antippen: Nutzungen hochzählen und – wenn sie einen Betrag hat – gleich die Buchung eintragen.
 * `buchung` ist null, wenn noch ein Betrag fehlt (dann öffnet die Oberfläche das Formular).
 */
export function vorlageEintragen(
  v: Vorlage,
  datum: Zeitpunkt,
  bestand: KontenBestand = { konten: [], wertpapiere: [] },
): { aenderung: Aenderung; vorlage: Vorlage; buchung: Buchung | null } {
  const vorlage = { ...v, nutzungen: v.nutzungen + 1 }
  const buchung = buchungAusVorlage(vorlage, datum, bestand)
  return {
    aenderung: { sichern: { vorlagen: [vorlage], ...(buchung ? { buchungen: [buchung] } : {}) } },
    vorlage,
    buchung,
  }
}
