/**
 * Dateien aus der App herausgeben: über das Teilen-Menü des Systems (iPhone/Mac – mit AirDrop,
 * „In Dateien sichern“ …) oder, wo das nicht geht, als normaler Download.
 */

const CSV_TYP = 'text/csv'

/** Text (CSV, JSON) oder fertige Bytes (xlsx, ods) */
export type Inhalt = string | Uint8Array<ArrayBuffer>

function datei(inhalt: Inhalt, name: string, typ = CSV_TYP): File {
  return new File([inhalt], name, { type: typ })
}

/** Kann dieser Browser Dateien über das Teilen-Menü weitergeben? */
export function dateienTeilbar(): boolean {
  try {
    const probe = datei('x', 'probe.csv')
    return typeof navigator !== 'undefined' && typeof navigator.share === 'function'
      && navigator.canShare?.({ files: [probe] }) === true
  } catch {
    return false
  }
}

/** Ergebnis der Weitergabe */
export type Weitergabe = 'geteilt' | 'abgebrochen' | 'geladen'

/** Als Download speichern (<a download>) */
export function herunterladen(inhalt: Inhalt, name: string, typ = CSV_TYP): void {
  const url = URL.createObjectURL(new Blob([inhalt], { type: typeof inhalt === 'string' ? `${typ};charset=utf-8` : typ }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  a.style.display = 'none'
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Safari braucht die Adresse noch einen Moment
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * Teilen-Menü öffnen, wenn möglich – sonst herunterladen.
 * Abbrechen im Teilen-Menü ist kein Fehler. Verweigert der Browser das Teilen
 * (z. B. Chrome bei .xlsx/.ods: „Permission denied“), wird die Datei stattdessen heruntergeladen.
 */
export async function weitergeben(inhalt: Inhalt, name: string, titel: string, typ = CSV_TYP): Promise<Weitergabe> {
  const f = datei(inhalt, name, typ)
  if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [f] })) {
    try {
      await navigator.share({ files: [f], title: titel })
      return 'geteilt'
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'abgebrochen'
      // NotAllowedError, DataError, TypeError …: dann eben als Download
      console.warn('Teilen nicht möglich, Datei wird heruntergeladen:', e)
    }
  }
  herunterladen(inhalt, name, typ)
  return 'geladen'
}
