/**
 * Änderungsprotokoll auf diesem Gerät: die letzten 100 Änderungen mit Zeit und Quelle.
 * Liegt nur lokal unter `werte` – wird weder synchronisiert noch in Sicherungen übernommen.
 */
import { anfuegen, ausAenderung, unterschied, type ProtokollEintrag, type Quelle } from '../logik/protokoll'
import type { Aenderung, Bestand } from './modelle'
import * as speicher from './speicher'

const SCHLUESSEL = 'protokoll'

/** Schreibvorgänge nacheinander, damit sich zwei Einträge nicht gegenseitig überschreiben */
let kette: Promise<unknown> = Promise.resolve()

function schreiben(e: ProtokollEintrag | null): Promise<void> {
  if (!e) return Promise.resolve()
  const schritt = kette.then(async () => {
    const liste = (await speicher.wert<ProtokollEintrag[]>(SCHLUESSEL)) ?? []
    await speicher.wertSetzen(SCHLUESSEL, anfuegen(liste, e))
  }).catch((f) => console.error('Protokoll:', f))   // das Protokoll darf nie eine Änderung verhindern
  kette = schritt
  return schritt
}

export function aenderungProtokollieren(vorher: Bestand, a: Aenderung, quelle: Quelle): Promise<void> {
  return schreiben(ausAenderung(vorher, a, quelle))
}

export function unterschiedProtokollieren(vorher: Bestand, nachher: Bestand, quelle: Quelle): Promise<void> {
  return schreiben(unterschied(vorher, nachher, quelle))
}

export async function protokollLaden(): Promise<ProtokollEintrag[]> {
  await kette
  return (await speicher.wert<ProtokollEintrag[]>(SCHLUESSEL)) ?? []
}

export async function protokollLeeren(): Promise<void> {
  await kette
  await speicher.wertLoeschen(SCHLUESSEL)
}
