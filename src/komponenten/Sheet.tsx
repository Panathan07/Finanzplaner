import { useEffect, useRef, type ReactNode } from 'react'
import { useScrollSperre } from './scrollSperre'

/** Anzahl offener Blätter – der Hintergrund bleibt gesperrt, solange eines offen ist */
let offeneBlaetter = 0

/**
 * Formular-Blatt wie `.sheet` auf dem iPhone: schiebt sich von unten herein, oben Abbrechen / Titel / Aktion.
 * Auf breiten Bildschirmen (Mac) als zentriertes Fenster.
 */
export function Sheet({
  titel, offen, schliessen, aktion, children,
}: {
  titel: string
  offen: boolean
  schliessen: () => void
  /** z. B. { text: 'Sichern', ausfuehren, deaktiviert } */
  aktion?: { text: string; ausfuehren: () => void; deaktiviert?: boolean }
  children: ReactNode
}) {
  const rahmen = useRef<HTMLDivElement>(null)
  useScrollSperre(rahmen, offen)

  // Escape schließt (Mac), ⌘↩ sichert – jeweils nur das oberste Blatt
  useEffect(() => {
    if (!offen) return
    const taste = (e: KeyboardEvent) => {
      // Liegt ein Dialog darüber, gehört die Taste ihm
      if (document.querySelector('.dialog-hintergrund')) return
      const alle = document.querySelectorAll('.blatt-hintergrund')
      if (alle[alle.length - 1] !== rahmen.current) return
      if (e.key === 'Escape') schliessen()
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && aktion && !aktion.deaktiviert) aktion.ausfuehren()
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [offen, schliessen, aktion])

  useEffect(() => {
    if (!offen) return
    offeneBlaetter++
    document.body.classList.add('blatt-offen')
    return () => {
      offeneBlaetter--
      if (offeneBlaetter === 0) document.body.classList.remove('blatt-offen')
    }
  }, [offen])

  if (!offen) return null
  return (
    <div className="blatt-hintergrund" ref={rahmen} onClick={schliessen}>
      <div className="blatt" role="dialog" aria-modal="true" aria-label={titel} onClick={(e) => e.stopPropagation()}>
        <header className="blatt-kopf">
          <button className="link" onClick={schliessen}>Abbrechen</button>
          <h2>{titel}</h2>
          {aktion ? (
            <button className="link fett" onClick={aktion.ausfuehren} disabled={aktion.deaktiviert}>{aktion.text}</button>
          ) : <span />}
        </header>
        <div className="blatt-inhalt">{children}</div>
      </div>
    </div>
  )
}
