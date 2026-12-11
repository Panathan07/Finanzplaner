/**
 * Kleine Bausteine für Planung und Dauerauftrag-Formular
 * (Stepper, Anzeige-Zeile wie LabeledContent ohne Eingabefeld).
 */
import type { ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'

/** Zeile „Titel … Wert“ nur zur Anzeige (wie LabeledContent) */
export function WertZeile({ titel, children }: { titel: ReactNode; children: ReactNode }) {
  return (
    <div className="zeile feld">
      <span className="feld-titel">{titel}</span>
      <span className="feld-wert zahl">{children}</span>
    </div>
  )
}

/** Stepper wie in SwiftUI: Text links, − / + rechts */
export function Stepper({ children, wert, setzen, min, max }: {
  children: ReactNode
  wert: number
  setzen: (w: number) => void
  min: number
  max: number
}) {
  return (
    <div className="zeile feld">
      <span className="feld-titel wachsen">{children}</span>
      <span className="stepper" role="group">
        <button type="button" aria-label="Weniger" disabled={wert <= min} onClick={() => setzen(Math.max(min, wert - 1))}>
          <Minus size={18} />
        </button>
        <span className="stepper-trenner" />
        <button type="button" aria-label="Mehr" disabled={wert >= max} onClick={() => setzen(Math.min(max, wert + 1))}>
          <Plus size={18} />
        </button>
      </span>
    </div>
  )
}
