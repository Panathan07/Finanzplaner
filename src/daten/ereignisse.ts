/**
 * Ereignisse zwischen Daten, Sicherung und Synchronisierung – ohne dass diese voneinander oder von der Oberfläche abhängen.
 */

/** Wird bei jeder Änderung durch den Nutzer ausgelöst (nicht bei Übernahme aus dem Abgleich) */
export const aenderungen = new EventTarget()

export function aenderungMelden() {
  aenderungen.dispatchEvent(new Event('geaendert'))
}

/** Fehler, die der Nutzer sehen soll (z. B. Speichern fehlgeschlagen) – die Oberfläche zeigt sie unten als Meldung */
export const fehler = new EventTarget()

export function fehlerMelden(text: string) {
  fehler.dispatchEvent(new CustomEvent<string>('fehler', { detail: text }))
}

/** Kurzer Grund aus einem Fehler (DOMException, Error …) */
export function fehlerGrund(e: unknown): string {
  if (e instanceof DOMException && e.name === 'QuotaExceededError') return 'Der Speicher auf dem Gerät ist voll.'
  if (e instanceof Error && e.message) return e.message
  return String(e)
}
