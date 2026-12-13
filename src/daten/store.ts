/**
 * Datenstand der App – außerhalb von React, damit Oberfläche, Sync und Planer denselben Weg benutzen.
 *
 * - Jede Änderung ist ein Änderungssatz: erst in EINER IndexedDB-Transaktion gesichert, dann angezeigt.
 *   Schlägt das Sichern fehl, bleibt der Stand wie gespeichert und es erscheint eine Meldung.
 * - Änderungen durch den Nutzer melden `aenderungen` (für Sync und Sicherung); Neuladen nach Sync/Planer nicht.
 * - React liest über `useDaten`/`useTeile` (DatenKontext.tsx); eine Ansicht zeichnet nur neu,
 *   wenn sich die Datenarten ändern, die sie abonniert hat.
 */
import { aenderungAnwenden, istLeer } from '../logik/aenderung'
import { leererBestand } from './arten'
import { aenderungMelden, fehlerGrund, fehlerMelden } from './ereignisse'
import type { Aenderung, Bestand } from './modelle'
import * as speicher from './speicher'

let bestand: Bestand = leererBestand()
/** Zählt jede Änderung – damit ein Neuladen keine gleichzeitige Änderung überschreibt */
let version = 0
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
  setzen(b)
}

function fehler(e: unknown) {
  console.error(e)
  fehlerMelden(`Konnte nicht gespeichert werden. ${fehlerGrund(e)}`)
}

/** Änderungssatz sichern und anzeigen; `false`, wenn das Sichern fehlgeschlagen ist (Meldung erscheint) */
export async function ausfuehren(a: Aenderung): Promise<boolean> {
  if (istLeer(a)) return true
  try {
    await speicher.anwenden(a)
  } catch (e) {
    fehler(e)
    return false
  }
  setzen(aenderungAnwenden(bestand, a))
  aenderungMelden()
  return true
}

/** Ganzen Bestand ersetzen (Import „Ersetzen“, Wiederherstellen) – meldet eine Änderung */
export async function ersetzen(neu: Bestand): Promise<boolean> {
  try {
    await speicher.bestandErsetzen(neu)
  } catch (e) {
    fehler(e)
    await neuLaden()
    return false
  }
  setzen(neu)
  aenderungMelden()
  return true
}

/** Stand neu aus dem Speicher lesen (nach Abgleich, Planer, Import) – meldet keine Änderung */
export async function neuLaden(): Promise<void> {
  for (let versuch = 0; versuch < 5; versuch++) {
    const vorher = version
    const b = await speicher.bestandLaden()
    // Kam während des Lesens eine Änderung dazu, noch einmal lesen (sonst wäre sie kurz unsichtbar)
    if (version === vorher) {
      setzen(b)
      return
    }
  }
  setzen(await speicher.bestandLaden())
}
