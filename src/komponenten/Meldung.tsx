/**
 * Fehlermeldung unten über der Tab-Leiste: Speichern fehlgeschlagen, unerwartete Fehler.
 * Verschwindet nach einigen Sekunden oder per ✕.
 */
import { useEffect, useState } from 'react'
import { fehler, fehlerGrund } from '../daten/ereignisse'

const ANZEIGE_MS = 10_000

export function Meldung() {
  const [text, setText] = useState<string | null>(null)

  useEffect(() => {
    let zeit = 0
    const zeigen = (t: string) => {
      setText(t)
      clearTimeout(zeit)
      zeit = window.setTimeout(() => setText(null), ANZEIGE_MS)
    }
    const ausDaten = (e: Event) => zeigen((e as CustomEvent<string>).detail)
    const unerwartet = (e: PromiseRejectionEvent | ErrorEvent) => {
      const grund = 'reason' in e ? e.reason : e.error ?? e.message
      console.error(grund)
      zeigen(`Etwas ist schiefgegangen: ${fehlerGrund(grund)}`)
    }
    fehler.addEventListener('fehler', ausDaten)
    window.addEventListener('unhandledrejection', unerwartet)
    window.addEventListener('error', unerwartet)
    return () => {
      clearTimeout(zeit)
      fehler.removeEventListener('fehler', ausDaten)
      window.removeEventListener('unhandledrejection', unerwartet)
      window.removeEventListener('error', unerwartet)
    }
  }, [])

  if (!text) return null
  return (
    <div className="update meldung-fehler einblenden" role="alert">
      <span>{text}</span>
      <button className="update-spaeter" onClick={() => setText(null)} aria-label="Schließen">✕</button>
    </div>
  )
}
