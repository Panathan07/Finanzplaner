/**
 * Datenstand der App – außerhalb von React, damit Oberfläche, Sync und Planer denselben Weg benutzen.
 *
 * - Jede Änderung ist ein Änderungssatz: erst in EINER IndexedDB-Transaktion gesichert, dann angezeigt.
 *   Schlägt das Sichern fehl, bleibt der Stand wie gespeichert und es erscheint eine Meldung.
 * - Änderungen durch den Nutzer melden `aenderungen` (für Sync und Sicherung); Neuladen nach Sync/Planer nicht.
 * - React liest über `useDaten`/`useTeile` (DatenKontext.tsx); eine Ansicht zeichnet nur neu,
 *   wenn sich die Datenarten ändern, die sie abonniert hat.
 */
import { aenderungAnwenden, istLeer, umkehren } from '../logik/aenderung'
import { leererBestand } from './arten'
import { aenderungMelden, fehlerGrund, fehlerMelden } from './ereignisse'
import type { Aenderung, Bestand } from './modelle'
import * as speicher from './speicher'
import { aenderungProtokollieren, unterschiedProtokollieren } from './protokoll'
import type { Quelle } from '../logik/protokoll'

let bestand: Bestand = leererBestand()
/** Zählt jede Änderung – damit ein Neuladen keine gleichzeitige Änderung überschreibt */
let version = 0
/** Erst nach `starten` ist `bestand` der echte Stand – vorher gäbe ein Vergleich nur „alles neu“ */
let gestartet = false
const zuhoerer = new Set<() => void>()

function setzen(neu: Bestand) {
  if (neu === bestand) return
  bestand = neu
  version++
  for (const z of zuhoerer) z()
}

/** Aktueller Stand (nur lesen) */
export function aktuell(): Bestand {
  return bestand
}

export function abonnieren(z: () => void): () => void {
  zuhoerer.add(z)
  return () => zuhoerer.delete(z)
}

/** Beim Start mit dem geladenen Stand füllen */
export function starten(b: Bestand): void {
  gestartet = true
  setzen(b)
}

function fehler(e: unknown) {
  console.error(e)
  fehlerMelden(`Konnte nicht gespeichert werden. ${fehlerGrund(e)}`)
}

/**
 * Änderungssatz sichern und anzeigen; `false`, wenn das Sichern fehlgeschlagen ist (Meldung erscheint).
 * Mit `rueckgaengig` (z. B. „Buchung gelöscht“) erscheint unten ein Hinweis mit „Rückgängig“.
 */
export async function ausfuehren(a: Aenderung, rueckgaengig?: string, quelle: Quelle = 'Eingabe'): Promise<boolean> {
  if (istLeer(a)) return true
  try {
    await speicher.anwenden(a)
  } catch (e) {
    fehler(e)
    return false
  }
  const basis = bestand
  setzen(aenderungAnwenden(basis, a))
  void aenderungProtokollieren(basis, a, quelle)
  if (rueckgaengig) anbieten(rueckgaengig, () => ausfuehren(umkehren(basis, a), undefined, 'Rückgängig'))
  aenderungMelden()
  return true
}

// MARK: Rückgängig

export interface RueckgaengigAngebot {
  text: string
  /** Stand direkt nach der Änderung – ändert sich danach etwas (auch durch einen Abgleich), gilt das Angebot nicht mehr */
  nach: Bestand
  ausfuehren: () => Promise<boolean>
}

let angebot: RueckgaengigAngebot | null = null
const angebotZuhoerer = new Set<() => void>()

function anbieten(text: string, zurueck: () => Promise<boolean>) {
  angebot = { text, nach: bestand, ausfuehren: zurueck }
  for (const z of angebotZuhoerer) z()
}

/** Letzte Änderung, die sich noch zurücknehmen lässt (sonst null) */
export function rueckgaengigAngebot(): RueckgaengigAngebot | null {
  return angebot && angebot.nach === bestand ? angebot : null
}

export function rueckgaengigAbonnieren(z: () => void): () => void {
  angebotZuhoerer.add(z)
  zuhoerer.add(z)
  return () => { angebotZuhoerer.delete(z); zuhoerer.delete(z) }
}

/** Nach einem Import o. Ä. (mehrere Schritte): „Rückgängig“ stellt den Stand `vorher` wieder her */
export function rueckgaengigAnbieten(text: string, vorher: Bestand): void {
  anbieten(text, () => ersetzen(vorher, 'Rückgängig'))
}

/** Letzte Änderung zurücknehmen; `false`, wenn das nicht (mehr) geht */
export async function rueckgaengigMachen(): Promise<boolean> {
  const a = rueckgaengigAngebot()
  angebot = null
  for (const z of angebotZuhoerer) z()
  return a ? a.ausfuehren() : false
}

/** Ganzen Bestand ersetzen (Import „Ersetzen“, Wiederherstellen) – meldet eine Änderung */
export async function ersetzen(neu: Bestand, quelle: Quelle = 'Import'): Promise<boolean> {
  try {
    await speicher.bestandErsetzen(neu)
  } catch (e) {
    fehler(e)
    await neuLaden()
    return false
  }
  void unterschiedProtokollieren(bestand, neu, quelle)
  setzen(neu)
  aenderungMelden()
  return true
}

/**
 * Stand neu aus dem Speicher lesen (nach Abgleich, Planer, Import) – meldet keine Änderung.
 * Mit `quelle` null kommt nichts ins Protokoll (der Aufrufer hat es schon selbst eingetragen).
 */
export async function neuLaden(quelle: Quelle | null = 'Neu geladen'): Promise<void> {
  for (let versuch = 0; versuch < 5; versuch++) {
    const vorher = version
    const b = await speicher.bestandLaden()
    // Kam während des Lesens eine Änderung dazu, noch einmal lesen (sonst wäre sie kurz unsichtbar)
    if (version === vorher) {
      geladen(b, quelle)
      return
    }
  }
  geladen(await speicher.bestandLaden(), quelle)
}

/** Neu gelesenen Stand anzeigen; was sich dabei geändert hat, kommt ins Protokoll */
function geladen(b: Bestand, quelle: Quelle | null) {
  if (gestartet && quelle) void unterschiedProtokollieren(bestand, b, quelle)
  setzen(b)
}
