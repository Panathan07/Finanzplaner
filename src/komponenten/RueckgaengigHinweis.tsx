/**
 * Hinweis unten nach dem Löschen oder einem Import: „Buchung gelöscht · Rückgängig“.
 * Verschwindet nach einigen Sekunden, per ✕ oder sobald sich etwas anderes ändert.
 */
import { useEffect, useState } from 'react'
import { rueckgaengigMachen, useRueckgaengig } from '../daten/DatenKontext'

const ANZEIGE_MS = 8_000

export function RueckgaengigHinweis() {
  const angebot = useRueckgaengig()
  const [weg, setWeg] = useState<object | null>(null)

  // Jedes neue Angebot einige Sekunden zeigen
  useEffect(() => {
    if (!angebot) return
    const zeit = window.setTimeout(() => setWeg(angebot), ANZEIGE_MS)
    return () => clearTimeout(zeit)
  }, [angebot])

  if (!angebot || weg === angebot) return null
  return (
    <div className="update rueckgaengig einblenden" role="status">
      <span>{angebot.text}</span>
      <button onClick={() => void rueckgaengigMachen()}>Rückgängig</button>
      <button className="update-spaeter" onClick={() => setWeg(angebot)} aria-label="Schließen">✕</button>
    </div>
  )
}
